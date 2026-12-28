import { parseHexColor, type Palette } from '../render/color';
import { cropRect, rasterize, type Crop, type Rect } from '../render/raster';
import { byId, context2d } from './dom';
import type { Run } from './simulation';

export interface View {
  readonly crop: Crop;
  readonly cellsPerDot: number;
  readonly palette: Palette;
}

const LOUPE_CELL = 3;
/** Fill at least this share of the room before giving up on whole device pixels per dot. */
const GOOD_FIT = 0.95;

/** The banner itself, and the loupe that shows the cells behind its dots. */
export class Stage {
  /** The banner at one pixel per dot, whatever size it is shown at. */
  readonly picture = document.createElement('canvas');
  readonly #canvas = byId('banner', HTMLCanvasElement);
  readonly #element = byId('stage', HTMLElement);
  readonly #loupe = byId('loupe', HTMLCanvasElement);
  readonly #pictureContext = context2d(this.picture);
  readonly #context = context2d(this.#canvas);
  readonly #loupeContext = context2d(this.#loupe);
  #run: Run | null = null;
  #cells: Uint32Array = new Uint32Array();
  #view: View;
  /** Where the loupe points, as a fraction of the banner. */
  #focus: { x: number; y: number } | null = null;

  constructor(view: View) {
    this.#view = view;
    this.#canvas.addEventListener('pointermove', (event) => {
      this.#pointAt(event);
    });
    this.#canvas.addEventListener('pointerdown', (event) => {
      this.#pointAt(event);
    });
    this.#canvas.addEventListener('pointerleave', () => {
      this.#setFocus(null);
    });
    this.#canvas.addEventListener('blur', () => {
      this.#setFocus(null);
    });
    this.#canvas.addEventListener('keydown', (event) => {
      this.#onKey(event);
    });
    new ResizeObserver(() => {
      this.#fit();
    }).observe(this.#element);
  }

  setView(view: View): void {
    this.#view = view;
    this.#element.style.setProperty('--banner-paper', view.palette.background);
    this.draw();
  }

  show(run: Run, frame: number): void {
    this.#run = run;
    this.#cells = run.frames[frame] ?? this.#cells;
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
    const off = parseHexColor(palette.background);
    for (let i = 0; i < raster.dots.length; i++) {
      const { r, g, b } = raster.dots[i] === 1 ? on : off;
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
    this.#context.imageSmoothingEnabled = false;
    this.#context.drawImage(this.picture, 0, 0, width, height);
    this.#drawLoupe();
  }

  #rect(run: Run): Rect {
    return cropRect(run.field, this.#view.crop);
  }

  /**
   * Whole device pixels per dot where that nearly fills the room, so dots stay crisp. Otherwise
   * the dots are drawn at the next whole size and the browser scales that down smoothly, which
   * keeps them even at any size.
   */
  #fit(): void {
    const { width, height } = this.picture;
    const style = getComputedStyle(this.#element);
    const roomX = this.#element.clientWidth - 2 * Number.parseFloat(style.paddingLeft);
    const roomY = this.#element.clientHeight - 2 * Number.parseFloat(style.paddingTop);
    const room = Math.min(roomX / width, roomY / height) * devicePixelRatio;
    if (!(room > 0)) return;
    const whole = Math.floor(room);
    const scale = whole >= room * GOOD_FIT ? whole : room;
    this.#canvas.width = width * Math.ceil(scale);
    this.#canvas.height = height * Math.ceil(scale);
    this.#canvas.style.inlineSize = `${String((width * scale) / devicePixelRatio)}px`;
    this.#canvas.style.blockSize = `${String((height * scale) / devicePixelRatio)}px`;
    this.#paint();
  }

  #pointAt(event: PointerEvent): void {
    const box = this.#canvas.getBoundingClientRect();
    this.#setFocus({
      x: (event.clientX - box.left) / box.width,
      y: (event.clientY - box.top) / box.height,
    });
  }

  #onKey(event: KeyboardEvent): void {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ];
    if (event.key === 'Escape') this.#setFocus(null);
    if (!move) return;
    event.preventDefault();
    const [dx = 0, dy = 0] = move;
    const from = this.#focus ?? { x: 0.5, y: 0.5 };
    this.#setFocus({
      x: Math.min(1, Math.max(0, from.x + dx * 0.02)),
      y: Math.min(1, Math.max(0, from.y + dy * 0.05)),
    });
  }

  #setFocus(focus: { x: number; y: number } | null): void {
    this.#focus = focus;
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
    const span = size / LOUPE_CELL;
    const left = rect.x + focus.x * rect.width - span / 2;
    const top = rect.y + focus.y * rect.height - span / 2;
    const context = this.#loupeContext;
    const { palette } = this.#view;
    const cell = LOUPE_CELL * ratio;
    context.fillStyle = palette.background;
    context.fillRect(0, 0, pixels, pixels);
    context.fillStyle = palette.cells;
    for (const index of this.#cells) {
      const cx = (index % run.field.width) - left;
      const cy = Math.floor(index / run.field.width) - top;
      if (cx > -1 && cy > -1 && cx < span && cy < span) {
        context.fillRect(cx * cell, cy * cell, cell - ratio, cell - ratio);
      }
    }
  }
}
