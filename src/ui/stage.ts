import { backdrop, parseHexColor, type Palette } from '../render/color';
import { cropRect, rasterize, type Crop, type Rect } from '../render/raster';
import { byId, context2d, radios } from './dom';
import type { Run } from './simulation';

export interface View {
  readonly crop: Crop;
  readonly cellsPerDot: number;
  readonly palette: Palette;
}

/** CSS pixels per cell in the loupe: wide enough for the copier, medium, and close enough to count. */
const LOUPE_CELLS = [2, 4, 10] as const;
/** Fill at least this share of the room before giving up on whole device pixels per dot. */
const GOOD_FIT = 0.95;

/** Remembers that the visitor has found the magnifier, so the hint can go. */
const HINT_KEY = 'magnifier-found';

const CENTRE = { x: 0.5, y: 0.5 };

/** The banner itself, and the loupe that shows the cells behind its dots. */
export class Stage {
  /** The banner at one pixel per dot, whatever size it is shown at. */
  readonly picture = document.createElement('canvas');
  readonly #canvas = byId('banner', HTMLCanvasElement);
  readonly #element = byId('stage', HTMLElement);
  readonly #loupe = byId('loupe', HTMLCanvasElement);
  /** The buttons beside the small banner. */
  readonly #side = byId('stage-side', HTMLElement);
  readonly #hint = byId('loupe-hint', HTMLElement);
  readonly #pin = byId('loupe-pin', HTMLInputElement);
  readonly #levels = radios('loupe-level');
  readonly #pictureContext = context2d(this.picture);
  readonly #context = context2d(this.#canvas);
  readonly #loupeContext = context2d(this.#loupe);
  #run: Run | null = null;
  #cells: Uint32Array = new Uint32Array();
  #view: View;
  /** Where the loupe points, as a fraction of the banner. */
  #focus: { x: number; y: number } | null = null;
  #level = 1;
  /** How much of the stage was scrolled out of view when the banner was last fitted. */
  #hidden = 0;

  constructor(view: View) {
    this.#view = view;
    for (const type of ['pointermove', 'pointerdown'] as const) {
      this.#canvas.addEventListener(type, (event) => {
        if (!this.#pin.checked) this.#setFocus(this.#place(event));
      });
    }
    for (const type of ['pointerleave', 'blur'] as const) {
      this.#canvas.addEventListener(type, () => {
        if (!this.#pin.checked) this.#setFocus(null);
      });
    }
    this.#canvas.addEventListener('click', (event) => {
      const release = this.#pin.checked && this.#isOnLoupe(event);
      this.#pin.checked = !release;
      this.#setFocus(release ? null : this.#place(event));
    });
    this.#canvas.addEventListener('keydown', (event) => {
      this.#onKey(event);
    });
    this.#pin.addEventListener('change', () => {
      this.#setFocus(this.#pin.checked ? (this.#focus ?? CENTRE) : null);
    });
    this.#levels.forEach((radio, level) => {
      radio.addEventListener('change', () => {
        this.#setLevel(level);
      });
    });
    // Browsers may restore the controls of an earlier visit.
    this.#pin.checked = false;
    this.#setLevel(this.#level);
    try {
      this.#hint.hidden = localStorage.getItem(HINT_KEY) !== null;
    } catch {
      // Without storage the hint comes back on every visit.
    }
    new ResizeObserver(() => {
      this.#fit();
    }).observe(this.#element);
    window.addEventListener('scroll', () => {
      if (this.#hiddenHeight() !== this.#hidden) this.#fit();
    });
  }

  setView(view: View): void {
    this.#view = view;
    const { cells, background } = view.palette;
    if (background !== null) this.#element.style.setProperty('--banner-paper', background);
    else this.#element.style.removeProperty('--banner-paper');
    this.#element.classList.toggle('no-paper', background === null);
    this.#element.classList.toggle('dark', background === null && backdrop(cells) === '#000000');
    this.draw();
  }

  show(run: Run, cells: Uint32Array): void {
    this.#run = run;
    this.#cells = cells;
    this.draw();
  }

  draw(): void {
    const run = this.#run;
    if (!run) return;
    const { palette, cellsPerDot } = this.#view;
    const raster = rasterize(this.#cells, run.field.width, this.#rect(run), cellsPerDot);
    const resized = this.picture.width !== raster.width || this.picture.height !== raster.height;
    if (resized) {
      this.picture.width = raster.width;
      this.picture.height = raster.height;
    }
    const image = this.#pictureContext.createImageData(raster.width, raster.height);
    const on = parseHexColor(palette.cells);
    // Without a background, dots that are off keep the transparent black they start with.
    const off = palette.background === null ? null : parseHexColor(palette.background);
    for (let i = 0; i < raster.dots.length; i++) {
      const color = raster.dots[i] === 1 ? on : off;
      if (!color) continue;
      const { r, g, b } = color;
      image.data[i * 4] = r;
      image.data[i * 4 + 1] = g;
      image.data[i * 4 + 2] = b;
      image.data[i * 4 + 3] = 255;
    }
    this.#pictureContext.putImageData(image, 0, 0);
    if (resized) this.#fit();
    else this.#paint();
  }

  /** Copy the picture to the page, every dot a square of whole pixels. */
  #paint(): void {
    const { width, height } = this.#canvas;
    this.#context.clearRect(0, 0, width, height);
    this.#context.imageSmoothingEnabled = false;
    this.#context.drawImage(this.picture, 0, 0, width, height);
    this.#drawLoupe();
  }

  #rect(run: Run): Rect {
    return cropRect(run.field, this.#view.crop);
  }

  /** The height of the stage above the window. It sticks before all of it is gone. */
  #hiddenHeight(): number {
    const { top, height } = this.#element.getBoundingClientRect();
    return Math.min(height, Math.max(0, -top));
  }

  /**
   * How far the stage has shrunk, from 0 for the full banner to 1 for the small one that stays in
   * view, and the room that the buttons take from the small one.
   */
  #shrink(): { share: number; besides: number; below: number } {
    const side = getComputedStyle(this.#side);
    const small = Number.parseFloat(side.blockSize);
    const full = this.#element.clientHeight;
    // The banner on its own has no such buttons, and a very low window keeps nothing in view.
    if (side.display === 'none' || !(small > 0) || small >= full) {
      return { share: 0, besides: 0, below: 0 };
    }
    const share = Math.min(1, this.#hidden / (full - small));
    const isBelow = side.getPropertyValue('--side').trim() === 'below';
    const [first] = this.#side.children;
    return {
      share,
      besides: isBelow ? 0 : this.#side.offsetWidth * share,
      below: isBelow ? (first?.clientHeight ?? 0) * share : 0,
    };
  }

  /**
   * Whole device pixels per dot where that nearly fills the room, so dots stay crisp. Otherwise
   * the dots are drawn at the next whole size and the browser scales that down smoothly, which
   * keeps them even at any size.
   */
  #fit(): void {
    const { width, height } = this.picture;
    const style = getComputedStyle(this.#element);
    this.#hidden = this.#hiddenHeight();
    const { share, besides, below } = this.#shrink();
    // Not quite 1, for windows with fractions of a pixel.
    this.#element.classList.toggle('compact', share > 0.98);
    const roomX = this.#element.clientWidth - 2 * Number.parseFloat(style.paddingLeft) - besides;
    const shown = this.#element.clientHeight - this.#hidden;
    const roomY = shown - 2 * Number.parseFloat(style.paddingTop) - below;
    this.#element.style.setProperty('--stage-shown', `${String(shown)}px`);
    const room = Math.min(roomX / width, roomY / height) * devicePixelRatio;
    if (!(room > 0)) return;
    const whole = Math.floor(room);
    const scale = whole >= room * GOOD_FIT ? whole : room;
    this.#canvas.width = width * Math.ceil(scale);
    this.#canvas.height = height * Math.ceil(scale);
    this.#canvas.style.inlineSize = `${String((width * scale) / devicePixelRatio)}px`;
    this.#canvas.style.blockSize = `${String((height * scale) / devicePixelRatio)}px`;
    // In the middle of the part that shows.
    this.#canvas.style.translate = `${String(-besides / 2)}px ${String((this.#hidden - below) / 2)}px`;
    this.#paint();
  }

  /** Where on the banner a pointer is, as fractions. */
  #place(event: MouseEvent): { x: number; y: number } {
    const box = this.#canvas.getBoundingClientRect();
    return {
      x: (event.clientX - box.left) / box.width,
      y: (event.clientY - box.top) / box.height,
    };
  }

  #isOnLoupe(event: MouseEvent): boolean {
    const box = this.#loupe.getBoundingClientRect();
    const dx = event.clientX - (box.left + box.width / 2);
    const dy = event.clientY - (box.top + box.height / 2);
    return Math.hypot(dx, dy) <= box.width / 2;
  }

  #onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ];
    if (event.key === 'Escape') {
      this.#pin.checked = false;
      this.#setFocus(null);
    }
    if (event.key === 'Enter' && !event.repeat) {
      this.#pin.checked = !this.#pin.checked;
      this.#setFocus(this.#focus ?? CENTRE);
    }
    if (event.key === '+' || event.key === '=') this.#setLevel(this.#level + 1);
    if (event.key === '-') this.#setLevel(this.#level - 1);
    if (!move || !this.#run) return;
    event.preventDefault();
    const [dx = 0, dy = 0] = move;
    const from = this.#focus ?? CENTRE;
    // Half of what the loupe shows, so that nothing is skipped on the way.
    const rect = this.#rect(this.#run);
    const step = this.#loupeSize() / this.#cellSize() / 2;
    this.#setFocus({
      x: Math.min(1, Math.max(0, from.x + (dx * step) / rect.width)),
      y: Math.min(1, Math.max(0, from.y + (dy * step) / rect.height)),
    });
  }

  #setLevel(level: number): void {
    this.#level = Math.min(LOUPE_CELLS.length - 1, Math.max(0, level));
    const radio = this.#levels[this.#level];
    if (radio) radio.checked = true;
    this.#drawLoupe();
  }

  #cellSize(): number {
    return LOUPE_CELLS[this.#level] ?? LOUPE_CELLS[1];
  }

  /** Read from the style, because a hidden loupe has no size. */
  #loupeSize(): number {
    return Number.parseFloat(getComputedStyle(this.#loupe).inlineSize);
  }

  #setFocus(focus: { x: number; y: number } | null): void {
    this.#focus = focus;
    if (focus && !this.#hint.hidden) {
      this.#hint.hidden = true;
      try {
        localStorage.setItem(HINT_KEY, '1');
      } catch {
        // Then only this visit knows.
      }
    }
    this.#drawLoupe();
  }

  #drawLoupe(): void {
    const run = this.#run;
    const focus = this.#focus;
    this.#loupe.hidden = focus === null || run === null;
    if (!focus || !run) return;

    const size = this.#loupe.clientWidth;
    const ratio = devicePixelRatio;
    const pixels = Math.round(size * ratio);
    if (this.#loupe.width !== pixels) {
      this.#loupe.width = pixels;
      this.#loupe.height = pixels;
    }
    const canvasBox = this.#canvas.getBoundingClientRect();
    const stageBox = this.#element.getBoundingClientRect();
    const x = canvasBox.left - stageBox.left + focus.x * canvasBox.width - size / 2;
    const y = canvasBox.top - stageBox.top + focus.y * canvasBox.height - size / 2;
    this.#loupe.style.transform = `translate(${String(x)}px, ${String(y)}px)`;

    const rect = this.#rect(run);
    // Whole device pixels, so that the cells and the gaps between them stay sharp.
    const cell = Math.round(this.#cellSize() * ratio);
    const gap = Math.floor(cell / 4);
    const span = pixels / cell;
    const left = Math.round((rect.x + focus.x * rect.width - span / 2) * cell) / cell;
    const top = Math.round((rect.y + focus.y * rect.height - span / 2) * cell) / cell;
    const context = this.#loupeContext;
    const { palette } = this.#view;
    context.clearRect(0, 0, pixels, pixels);
    if (palette.background !== null) {
      context.fillStyle = palette.background;
      context.fillRect(0, 0, pixels, pixels);
    }
    context.fillStyle = palette.cells;
    for (const index of this.#cells) {
      const cx = (index % run.field.width) - left;
      const cy = Math.floor(index / run.field.width) - top;
      if (cx > -1 && cy > -1 && cx < span && cy < span) {
        context.fillRect(Math.round(cx * cell), Math.round(cy * cell), cell - gap, cell - gap);
      }
    }
  }
}
