import { Field } from '../life/field';
import { bitmapFromRows, getPixel } from '../ticker/bitmap';
import { MIN_COLUMNS, PERIOD } from '../ticker/machine';
import { pictured } from './diagram';
import { context2d } from './dom';

/** One loop of a small pattern: the live cells of every generation, as positions in a box. */
export interface SampleLoop {
  readonly width: number;
  readonly height: number;
  readonly frames: readonly (readonly { readonly x: number; readonly y: number }[])[];
}

/** Generations a glider and a small spaceship take to look the same again. */
const SHIP_PERIOD = 4;

export function gliderSample(): SampleLoop {
  const size = 18;
  // One square further along both axes every period, so it is back after `size` of them.
  return flight(['.#.', '..#', '###'], size, size, size * SHIP_PERIOD, 'right');
}

export function spaceshipSample(): SampleLoop {
  const width = 28;
  return flight(['.#..#', '#....', '#...#', '####.'], width, 18, (width / 2) * SHIP_PERIOD, 'left');
}

/** A pattern that leaves the box on one side and comes back in on the other. */
function flight(
  rows: readonly string[],
  width: number,
  height: number,
  generations: number,
  towards: 'left' | 'right',
): SampleLoop {
  const bitmap = bitmapFromRows(rows);
  // Far enough from the border of the field for the whole flight, in whole boxes.
  const field = new Field(width * 4, height * 4);
  const startX = towards === 'left' ? width * 3 : width;
  const startY = height + Math.floor((height - bitmap.rows) / 2);
  for (let y = 0; y < bitmap.rows; y++) {
    for (let x = 0; x < bitmap.columns; x++) {
      if (getPixel(bitmap, x, y)) field.set(startX + x, startY + y);
    }
  }
  const frames = Array.from({ length: generations }, () => {
    const cells = Array.from(field.cells(), (cell) => ({
      x: (cell % field.width) % width,
      y: Math.floor(cell / field.width) % height,
    }));
    field.step();
    return cells;
  });
  return { width, height, frames };
}

/** The end of the real tape, with every pixel of the message lit. */
export function eaterSample(): SampleLoop {
  const box = { x: -125, y: -9, width: 46, height: 18 };
  const { field, origin } = pictured('#'.repeat(MIN_COLUMNS));
  const frames = Array.from({ length: PERIOD }, () => {
    const cells = Array.from(field.cells(), (cell) => ({
      x: (cell % field.width) - origin.x - box.x,
      y: Math.floor(cell / field.width) - origin.y - box.y,
    })).filter(({ x, y }) => x >= 0 && y >= 0 && x < box.width && y < box.height);
    field.step();
    return cells;
  });
  return { width: box.width, height: box.height, frames };
}

/** A small pattern that runs in a loop on a canvas. */
export class Sample {
  readonly #canvas: HTMLCanvasElement;
  readonly #loop: SampleLoop;
  #frame = 0;

  constructor(canvas: HTMLCanvasElement, loop: SampleLoop) {
    this.#canvas = canvas;
    this.#loop = loop;
    canvas.style.aspectRatio = `${String(loop.width)} / ${String(loop.height)}`;
    new ResizeObserver(() => {
      this.draw();
    }).observe(canvas);
  }

  step(): void {
    this.#frame = (this.#frame + 1) % this.#loop.frames.length;
    this.draw();
  }

  draw(): void {
    const { width, height, frames } = this.#loop;
    // Whole device pixels per cell, so that all cells look the same.
    const cell = Math.max(1, Math.ceil((this.#canvas.clientWidth * devicePixelRatio) / width));
    if (this.#canvas.width !== width * cell) {
      this.#canvas.width = width * cell;
      this.#canvas.height = height * cell;
    }
    const context = context2d(this.#canvas);
    context.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
    context.fillStyle = getComputedStyle(this.#canvas).color;
    const gap = Math.floor(cell / 6);
    for (const { x, y } of frames[this.#frame] ?? []) {
      context.fillRect(x * cell, y * cell, cell - gap, cell - gap);
    }
  }
}
