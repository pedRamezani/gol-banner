import { describe, expect, it } from 'vitest';
import { cropRect } from '../src/render/raster';
import { bitmapFromRows, getPixel, resizeColumns, type Bitmap } from '../src/ticker/bitmap';
import { buildTicker, isLoopLength, loopLengthFor, type Ticker } from '../src/ticker/build';
import { LETTERINGS, setText } from '../src/ticker/font';
import { GOLLY_ARTWORK } from '../src/ticker/golly';
import { COLUMN_CELLS, ROW_CELLS } from '../src/ticker/machine';
import { randomBitmap } from './random';

/** Read the ships on the tape back into pixels, left to right. */
function readTape(ticker: Ticker, rows: number, columns: number): string[] {
  const { field, tape } = ticker;
  const alive = new Set(field.cells());
  return Array.from({ length: rows }, (_, row) => {
    let line = '';
    for (let column = columns; column > 0; column--) {
      const x = tape.right - column * COLUMN_CELLS;
      const y = Math.round(tape.top + (row + 0.5) * ROW_CELLS);
      let count = 0;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = 0; dx < 5; dx++) if (alive.has((y + dy) * field.width + x + dx)) count++;
      }
      line += count > 0 ? '#' : '.';
    }
    return line;
  });
}

function rowsOf(bitmap: Bitmap): string[] {
  return Array.from({ length: bitmap.rows }, (_, y) =>
    Array.from({ length: bitmap.columns }, (_, x) => (getPixel(bitmap, x, y) ? '#' : '.')).join(''),
  );
}

describe('buildTicker', () => {
  it.each([
    ['the shortest loop', randomBitmap(21, 7, 0.5)],
    ['a single row, all lit', randomBitmap(41, 1, 1)],
    ['two rows, all lit', randomBitmap(25, 2, 1)],
    ['the original size', randomBitmap(41, 11, 0.5)],
    ['tall lettering', randomBitmap(61, 10, 0.6, 3)],
    ['a dense block', randomBitmap(41, 10, 1)],
    ['a long loop', randomBitmap(121, 7, 0.5)],
    ['the most rows', randomBitmap(29, 16, 0.7)],
    ['the Golly artwork', GOLLY_ARTWORK],
    ['a blank message', randomBitmap(21, 10, 0)],
  ])('is back at its first generation after one loop: %s', (_, bitmap) => {
    const { field, loopGenerations } = buildTicker({ bitmap, tapeColumns: 30, galaxies: false });
    const start = field.cells();
    field.step(loopGenerations / 2);
    const lit = bitmap.bits.includes(1);
    if (lit) expect(field.cells()).not.toEqual(start);
    field.step(loopGenerations / 2);
    expect(field.cells()).toEqual(start);
  });

  it('keeps the galaxies out of the way of the ships', () => {
    const { field, loopGenerations } = buildTicker({
      bitmap: randomBitmap(21, 11, 0.8),
      tapeColumns: 30,
      galaxies: true,
    });
    const start = field.cells();
    // Galaxies have period 8, so the whole pattern needs four turns.
    field.step(loopGenerations * 4);
    expect(field.cells()).toEqual(start);
  });

  it('prints the message, left to right', () => {
    const bitmap = bitmapFromRows([
      '#...#.#...................................'.slice(0, 41),
      '#####.#...................................'.slice(0, 41),
      '#...#.#...................................'.slice(0, 41),
    ]);
    const ticker = buildTicker({ bitmap, tapeColumns: 45, galaxies: false });
    const expected = rowsOf(bitmap);
    readTape(ticker, 3, 41).forEach((line, row) => {
      const source = expected[row] ?? '';
      expect(source + source).toContain(line);
    });
    // Every row must be turned by the same amount.
    const turns = readTape(ticker, 3, 41).map((line, row) => {
      const source = expected[row] ?? '';
      return Array.from({ length: 41 }, (_, i) => i).filter(
        (i) => source.slice(i) + source.slice(0, i) === line,
      );
    });
    const shared = (turns[0] ?? []).filter((turn) => turns.every((t) => t.includes(turn)));
    expect(shared).toHaveLength(1);
  });

  it.each([
    ['the shortest tape', LETTERINGS[0], 30],
    ['bold', LETTERINGS[1], 45],
    ['light', LETTERINGS[2], 90],
    ['the longest tape', LETTERINGS[0], 160],
  ])('keeps the machine out of the tape in every generation: %s', (_, lettering, tapeColumns) => {
    const source = setText('Life', lettering);
    const bitmap = resizeColumns(source, loopLengthFor(source.columns));
    const { field, tape, loopGenerations } = buildTicker({ bitmap, tapeColumns, galaxies: false });
    const {
      y: top,
      height,
      width,
    } = cropRect({ width: field.width, height: field.height, tape }, 'tape');
    // Every ship stays within three cells of the middle of its row; the eaters are further left.
    const eaters = tape.right - (tapeColumns - 4) * COLUMN_CELLS;
    const strays = new Set<string>();
    for (let generation = 0; generation < loopGenerations; generation++) {
      for (const cell of field.cells()) {
        const x = cell % field.width;
        const y = Math.floor(cell / field.width);
        if (x < eaters || x >= width || y < top || y >= top + height) continue;
        const row = Math.floor((y - tape.top) / ROW_CELLS);
        const middle = tape.top + (row + 0.5) * ROW_CELLS;
        if (row < 0 || row >= bitmap.rows || Math.abs(y - middle) > 3) {
          strays.add(`${String(x)},${String(y)}`);
        }
      }
      field.step(1);
    }
    expect([...strays]).toEqual([]);
  });

  it('refuses loops it cannot build', () => {
    expect(() =>
      buildTicker({ bitmap: randomBitmap(40, 7, 0.5), tapeColumns: 30, galaxies: false }),
    ).toThrow(RangeError);
  });
});

describe('loopLengthFor', () => {
  it('rounds up to a buildable loop', () => {
    expect([0, 21, 22, 25, 41, 42].map(loopLengthFor)).toEqual([21, 21, 25, 25, 41, 45]);
    for (let columns = 1; columns < 200; columns++) {
      const loop = loopLengthFor(columns);
      expect(isLoopLength(loop)).toBe(true);
      expect(loop).toBeGreaterThanOrEqual(columns);
    }
  });
});
