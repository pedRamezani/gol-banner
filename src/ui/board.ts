import { getPixel, withPixel, type Bitmap } from '../ticker/bitmap';
import { byId, context2d } from './dom';

interface Listeners {
  /** A stroke is about to change the bitmap. */
  readonly onStroke: () => void;
  readonly onChange: (bitmap: Bitmap) => void;
}

interface Point {
  readonly column: number;
  readonly row: number;
}

const MIN_CELL = 10;
const MAX_CELL = 24;

/** The message as stones on a Go board. Click, drag, or use the keyboard to edit. */
export class Board {
  readonly #canvas = byId('board', HTMLCanvasElement);
  readonly #scroller = byId('board-scroller', HTMLElement);
  readonly #status = byId('board-status', HTMLElement);
  readonly #context = context2d(this.#canvas);
  readonly #listeners: Listeners;
  #bitmap: Bitmap;
  #cell = MIN_CELL;
  #cursor: Point = { column: 0, row: 0 };
  /** Whether the current mouse stroke places or removes stones. */
  #placing: boolean | null = null;

  constructor(bitmap: Bitmap, listeners: Listeners) {
    this.#bitmap = bitmap;
    this.#listeners = listeners;
    this.#canvas.addEventListener('pointerdown', (event) => {
      // Touch keeps panning the board, so it edits on click instead.
      if (event.pointerType === 'touch' || event.button !== 0) return;
      const point = this.#locate(event);
      if (!point) return;
      this.#canvas.setPointerCapture(event.pointerId);
      this.#placing = !getPixel(this.#bitmap, point.column, point.row);
      this.#listeners.onStroke();
      this.#place(point, this.#placing);
    });
    this.#canvas.addEventListener('pointermove', (event) => {
      if (this.#placing === null) return;
      const point = this.#locate(event);
      if (point) this.#place(point, this.#placing);
    });
    const endStroke = (): void => {
      this.#placing = null;
    };
    this.#canvas.addEventListener('pointerup', endStroke);
    this.#canvas.addEventListener('pointercancel', endStroke);
    this.#canvas.addEventListener('click', (event) => {
      if (!(event instanceof PointerEvent) || event.pointerType !== 'touch') return;
      const point = this.#locate(event);
      if (point) this.#toggle(point);
    });
    this.#canvas.addEventListener('keydown', (event) => {
      this.#onKey(event);
    });
    for (const type of ['focus', 'blur'] as const) {
      this.#canvas.addEventListener(type, () => {
        this.#draw();
      });
    }
    new ResizeObserver(() => {
      this.#draw();
    }).observe(this.#scroller);
  }

  setBitmap(bitmap: Bitmap): void {
    this.#bitmap = bitmap;
    this.#cursor = {
      column: Math.min(this.#cursor.column, bitmap.columns - 1),
      row: Math.min(this.#cursor.row, bitmap.rows - 1),
    };
    this.#draw();
  }

  #toggle(point: Point): void {
    this.#listeners.onStroke();
    this.#place(point, !getPixel(this.#bitmap, point.column, point.row));
  }

  #place(point: Point, lit: boolean): void {
    this.#cursor = point;
    if (getPixel(this.#bitmap, point.column, point.row) !== lit) {
      this.#bitmap = withPixel(this.#bitmap, point.column, point.row, lit);
      this.#listeners.onChange(this.#bitmap);
    }
    this.#draw();
  }

  #locate(event: MouseEvent): Point | null {
    const box = this.#canvas.getBoundingClientRect();
    const column = Math.floor((event.clientX - box.left) / this.#cell);
    const row = Math.floor((event.clientY - box.top) / this.#cell);
    const inside =
      column >= 0 && row >= 0 && column < this.#bitmap.columns && row < this.#bitmap.rows;
    return inside ? { column, row } : null;
  }

  #onKey(event: KeyboardEvent): void {
    const { column, row } = this.#cursor;
    switch (event.key) {
      case 'ArrowLeft':
        this.#cursor = { column: Math.max(0, column - 1), row };
        break;
      case 'ArrowRight':
        this.#cursor = { column: Math.min(this.#bitmap.columns - 1, column + 1), row };
        break;
      case 'ArrowUp':
        this.#cursor = { column, row: Math.max(0, row - 1) };
        break;
      case 'ArrowDown':
        this.#cursor = { column, row: Math.min(this.#bitmap.rows - 1, row + 1) };
        break;
      case ' ':
      case 'Enter':
        this.#toggle(this.#cursor);
        break;
      default:
        return;
    }
    event.preventDefault();
    this.#draw();
    this.#announce();
    const x = this.#cursor.column * this.#cell;
    const { scrollLeft, clientWidth } = this.#scroller;
    if (x < scrollLeft || x + this.#cell > scrollLeft + clientWidth) {
      this.#scroller.scrollLeft = x - clientWidth / 2;
    }
  }

  #announce(): void {
    const { column, row } = this.#cursor;
    const state = getPixel(this.#bitmap, column, row) ? 'stone' : 'empty';
    this.#status.textContent = `Column ${String(column + 1)}, row ${String(row + 1)}, ${state}`;
  }

  #draw(): void {
    const { columns, rows } = this.#bitmap;
    const fit = Math.floor(this.#scroller.clientWidth / columns);
    this.#cell = Math.min(MAX_CELL, Math.max(MIN_CELL, fit));
    const cell = this.#cell;
    const ratio = devicePixelRatio;
    const width = columns * cell;
    const height = rows * cell;
    this.#canvas.width = Math.round(width * ratio);
    this.#canvas.height = Math.round(height * ratio);
    this.#canvas.style.inlineSize = `${String(width)}px`;
    this.#canvas.style.blockSize = `${String(height)}px`;

    const style = getComputedStyle(this.#canvas);
    const context = this.#context;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    context.strokeStyle = style.getPropertyValue('--color-rule');
    context.lineWidth = 1;
    context.beginPath();
    for (let x = 0; x < columns; x++) {
      const at = Math.floor((x + 0.5) * cell) + 0.5;
      context.moveTo(at, cell / 2);
      context.lineTo(at, height - cell / 2);
    }
    for (let y = 0; y < rows; y++) {
      const at = Math.floor((y + 0.5) * cell) + 0.5;
      context.moveTo(cell / 2, at);
      context.lineTo(width - cell / 2, at);
    }
    context.stroke();

    context.fillStyle = style.getPropertyValue('--color-ink');
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        if (!getPixel(this.#bitmap, x, y)) continue;
        context.beginPath();
        context.arc((x + 0.5) * cell + 0.5, (y + 0.5) * cell + 0.5, cell * 0.44, 0, Math.PI * 2);
        context.fill();
      }
    }

    if (this.#canvas.matches(':focus-visible')) {
      const { column, row } = this.#cursor;
      context.strokeStyle = style.getPropertyValue('--color-focus');
      context.lineWidth = 2;
      context.strokeRect(column * cell + 1, row * cell + 1, cell - 1, cell - 1);
    }
  }
}
