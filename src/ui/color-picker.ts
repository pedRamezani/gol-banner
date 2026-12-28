import {
  hsvToHex,
  isHexStart,
  normalizeHex,
  parseHexColor,
  rgbToHsv,
  type Hsv,
} from '../render/color';
import { byId } from './dom';
import { createIcon } from './icons';

const SWATCHES: readonly (readonly [name: string, color: string])[] = [
  ['Black', '#000000'],
  ['Slate', '#15191f'],
  ['Golly grey', '#333333'],
  ['Stone', '#8a8577'],
  ['Shell', '#f7f6f0'],
  ['White', '#ffffff'],
  ['Red', '#c8321f'],
  ['Orange', '#e8762c'],
  ['Kaya', '#d8b56d'],
  ['Yellow', '#f5d327'],
  ['Moss', '#7a8b2a'],
  ['Green', '#1f7a4a'],
  ['Teal', '#127c80'],
  ['Sky', '#8cc7e8'],
  ['Blue', '#1f55b5'],
  ['Navy', '#152a52'],
  ['Plum', '#7a2e5d'],
  ['Pink', '#f2a7b5'],
];
const PANEL_GAP = 6;
const HEX_HINT = 'Three or six digits, 0–9 and A–F';
const HEX_ERROR = 'Use three or six digits, 0–9 and A–F.';
let count = 0;

/** A button that opens swatches, a shade field, a hue slider and a hex field. */
export class ColorPicker {
  readonly #trigger = document.createElement('button');
  readonly #panel = document.createElement('div');
  readonly #area = document.createElement('div');
  readonly #thumb = document.createElement('span');
  readonly #hue = document.createElement('input');
  readonly #hex = document.createElement('input');
  readonly #help = document.createElement('p');
  readonly #swatches = new Map<string, HTMLButtonElement>();
  readonly #none = document.createElement('button');
  readonly #onPick: (color: string) => void;
  /** Kept beside the hex value, which forgets the hue of greys. */
  #hsv: Hsv = { h: 0, s: 0, v: 0 };
  /** Null stands for no colour at all. */
  #value: string | null = '#000000';

  /** With `onNone`, the panel also offers to have no colour. */
  constructor(
    host: HTMLElement,
    label: string,
    onPick: (color: string) => void,
    onNone?: (color: null) => void,
  ) {
    this.#onPick = onPick;
    const id = `color-panel-${String(++count)}`;

    const chip = document.createElement('span');
    chip.className = 'color-chip';
    this.#trigger.type = 'button';
    this.#trigger.className = 'button color-trigger';
    this.#trigger.setAttribute('popovertarget', id);
    this.#trigger.append(chip, label, createIcon('chevron'));

    this.#panel.id = id;
    this.#panel.className = 'color-panel';
    this.#panel.popover = 'auto';
    this.#panel.role = 'dialog';
    this.#panel.ariaLabel = `${label} colour`;
    this.#panel.append(
      this.#buildSwatches(),
      this.#buildArea(),
      this.#buildHue(),
      this.#buildHex(id),
      this.#help,
    );
    if (onNone) this.#panel.prepend(this.#buildNone(onNone));
    this.#panel.addEventListener('toggle', () => {
      this.#positionPanel();
    });
    for (const type of ['resize', 'scroll'] as const) {
      window.addEventListener(type, () => {
        this.#positionPanel();
      });
    }
    host.append(this.#trigger, this.#panel);
  }

  setValue(value: string | null): void {
    if (value !== this.#value) {
      this.#value = value;
      // Only recompute when the change came from outside this shade.
      if (value !== null && hsvToHex(this.#hsv) !== value) {
        const hsv = rgbToHsv(parseHexColor(value));
        this.#hsv = hsv.s === 0 ? { ...hsv, h: this.#hsv.h } : hsv;
      }
    }
    this.#render();
  }

  #pick(value: string): void {
    this.setValue(value);
    this.#onPick(value);
  }

  #pickHsv(patch: Partial<Hsv>): void {
    this.#hsv = { ...this.#hsv, ...patch };
    this.#pick(hsvToHex(this.#hsv));
  }

  #buildNone(onNone: (color: null) => void): HTMLElement {
    this.#none.type = 'button';
    this.#none.className = 'button no-color';
    this.#none.append(createIcon('check'), 'None, transparent');
    this.#none.addEventListener('click', () => {
      this.setValue(null);
      onNone(null);
    });
    return this.#none;
  }

  #buildSwatches(): HTMLElement {
    const group = document.createElement('div');
    group.className = 'swatches';
    for (const [name, color] of SWATCHES) {
      const button = document.createElement('button');
      const { r, g, b } = parseHexColor(color);
      button.type = 'button';
      button.className = 'swatch';
      button.classList.toggle('dark', r * 0.3 + g * 0.59 + b * 0.11 < 140);
      button.ariaLabel = name;
      button.title = name;
      button.style.setProperty('--swatch', color);
      button.append(createIcon('check'));
      button.addEventListener('click', () => {
        this.#pick(color);
      });
      this.#swatches.set(color, button);
      group.append(button);
    }
    return group;
  }

  #buildArea(): HTMLElement {
    const area = this.#area;
    area.className = 'shade-area';
    area.tabIndex = 0;
    area.role = 'slider';
    area.ariaLabel = 'Shade. Left and right change saturation, up and down brightness';
    area.ariaValueMin = '0';
    area.ariaValueMax = '100';
    this.#thumb.className = 'shade-thumb';
    area.append(this.#thumb);

    const pickAt = (event: PointerEvent): void => {
      const box = area.getBoundingClientRect();
      this.#pickHsv({
        s: clamp((event.clientX - box.left) / box.width),
        v: 1 - clamp((event.clientY - box.top) / box.height),
      });
    };
    area.addEventListener('pointerdown', (event) => {
      area.setPointerCapture(event.pointerId);
      pickAt(event);
    });
    area.addEventListener('pointermove', (event) => {
      if (area.hasPointerCapture(event.pointerId)) pickAt(event);
    });
    area.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 0.1 : 0.02;
      const { s, v } = this.#hsv;
      if (event.key === 'ArrowLeft') this.#pickHsv({ s: clamp(s - step) });
      else if (event.key === 'ArrowRight') this.#pickHsv({ s: clamp(s + step) });
      else if (event.key === 'ArrowUp') this.#pickHsv({ v: clamp(v + step) });
      else if (event.key === 'ArrowDown') this.#pickHsv({ v: clamp(v - step) });
      else return;
      event.preventDefault();
    });
    return area;
  }

  #buildHue(): HTMLElement {
    this.#hue.type = 'range';
    this.#hue.className = 'hue';
    this.#hue.min = '0';
    this.#hue.max = '359';
    this.#hue.ariaLabel = 'Hue';
    this.#hue.addEventListener('input', () => {
      this.#pickHsv({ h: this.#hue.valueAsNumber });
    });
    return this.#hue;
  }

  #buildHex(id: string): HTMLElement {
    const label = document.createElement('label');
    label.className = 'hex label';
    this.#help.id = `${id}-help`;
    this.#help.className = 'hex-help';
    this.#help.role = 'status';
    this.#hex.type = 'text';
    this.#hex.maxLength = 7;
    this.#hex.spellcheck = false;
    this.#hex.autocomplete = 'off';
    this.#hex.setAttribute('aria-describedby', this.#help.id);
    this.#hex.addEventListener('input', () => {
      const color = normalizeHex(this.#hex.value);
      // Three digits may be the start of six, so they wait for the field to be left.
      if (color && this.#hex.value.replace('#', '').length === 6) this.#pick(color);
      else this.#showError(isHexStart(this.#hex.value) ? '' : HEX_ERROR);
    });
    // Enter only fires `change`. Leaving with the text the field was entered with only fires `blur`.
    for (const type of ['change', 'blur'] as const) {
      this.#hex.addEventListener(type, () => {
        this.#commitHex();
      });
    }
    label.append('Hex', this.#hex);
    return label;
  }

  #commitHex(): void {
    // Without a colour the field is empty, and may stay so.
    if (this.#value === null && this.#hex.value.trim() === '') {
      this.#showError('');
      return;
    }
    const color = normalizeHex(this.#hex.value);
    if (color && color !== this.#value) this.#pick(color);
    else this.#showError(color ? '' : HEX_ERROR);
  }

  #showError(message: string): void {
    const help = message === '' ? HEX_HINT : message;
    // Screen readers may repeat a status that is written again, even with the same text.
    if (this.#help.textContent !== help) this.#help.textContent = help;
    this.#help.classList.toggle('error', message !== '');
    this.#hex.ariaInvalid = message === '' ? null : 'true';
  }

  #render(): void {
    const { h, s, v } = this.#hsv;
    for (const element of [this.#trigger, this.#panel]) {
      element.style.setProperty('--picked', this.#value ?? hsvToHex(this.#hsv));
      element.style.setProperty('--hue', hsvToHex({ h, s: 1, v: 1 }));
    }
    this.#trigger.classList.toggle('none', this.#value === null);
    this.#none.ariaPressed = String(this.#value === null);
    for (const [color, button] of this.#swatches) {
      button.ariaPressed = String(color === this.#value);
    }
    this.#thumb.style.insetInlineStart = `${String(s * 100)}%`;
    this.#thumb.style.insetBlockStart = `${String((1 - v) * 100)}%`;
    this.#area.ariaValueNow = String(Math.round(s * 100));
    this.#area.ariaValueText = `Saturation ${percent(s)}, brightness ${percent(v)}`;
    this.#hue.value = String(Math.round(h));
    if (this.#value === null) this.#hex.value = '';
    else if (normalizeHex(this.#hex.value) !== this.#value) this.#hex.value = this.#value;
    this.#showError('');
  }

  /**
   * Below the button if it fits, else beside it, else above. Where that would cover the banner,
   * which stays at the top of the window, the panel sits at the bottom instead.
   */
  #positionPanel(): void {
    if (!this.#panel.matches(':popover-open')) return;
    const anchor = this.#trigger.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = this.#panel;
    const { clientWidth, clientHeight } = document.documentElement;
    const below = anchor.bottom + PANEL_GAP;
    const beside = anchor.left - offsetWidth - PANEL_GAP;
    let top = below;
    let left = Math.min(anchor.left, clientWidth - offsetWidth - PANEL_GAP);
    if (below + offsetHeight > clientHeight) {
      if (beside >= PANEL_GAP) {
        left = beside;
        top = clientHeight - offsetHeight - PANEL_GAP;
      } else {
        top = anchor.top - offsetHeight - PANEL_GAP;
      }
    }
    const banner = byId('stage', HTMLElement).getBoundingClientRect();
    if (top < banner.bottom) top = clientHeight - offsetHeight - PANEL_GAP;
    top = Math.max(PANEL_GAP, top);
    left = Math.max(PANEL_GAP, left);
    this.#panel.style.insetBlockStart = `${String(top)}px`;
    this.#panel.style.insetInlineStart = `${String(left)}px`;
  }
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function percent(value: number): string {
  return `${String(Math.round(value * 100))}%`;
}
