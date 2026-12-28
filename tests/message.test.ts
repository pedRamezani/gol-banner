import { describe, expect, it } from 'vitest';
import { decodeRle, encodeRle } from '../src/life/rle';
import {
  bitmapFromRows,
  createBitmap,
  getPixel,
  inkWidth,
  resizeColumns,
  shift,
  trimColumns,
  withLine,
  type Bitmap,
  type Point,
} from '../src/ticker/bitmap';
import { LETTERINGS, letteringRows, setText, substitutions } from '../src/ticker/font';
import { PERIOD } from '../src/ticker/machine';
import { planLoop, SPEEDS, usefulGaps } from '../src/ticker/plan';
import { randomBitmap, randomSource } from './random';

function print(bitmap: Bitmap): string[] {
  return Array.from({ length: bitmap.rows }, (_, y) =>
    Array.from({ length: bitmap.columns }, (_, x) => (getPixel(bitmap, x, y) ? '#' : '.')).join(''),
  );
}

describe('setText', () => {
  it('draws letters the right way up', () => {
    expect(print(setText('Fc', 'light'))).toEqual([
      '#####.....',
      '#.........',
      '#......##.',
      '####..#..#',
      '#.....#...',
      '#.....#..#',
      '#......##.',
    ]);
  });

  it.each(LETTERINGS)('draws every %s character in its own shape', (lettering) => {
    const shapes = new Map<string, string>();
    for (let code = 0x21; code < 0x7f; code++) {
      const char = String.fromCharCode(code);
      const shape = print(setText(char, lettering)).join('\n');
      expect(shapes.get(shape), `has the same shape as ${char}`).toBeUndefined();
      shapes.set(shape, char);
    }
  });

  it.each(['tall', 'bold'] as const)('keeps the legs of m and w apart in %s', (lettering) => {
    for (const char of 'mwMW') expect(print(setText(char, lettering))).toContain('##.#.##');
  });

  it('has a glyph for every printable character in every lettering', () => {
    const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
    expect(substitutions(all).size).toBe(0);
    for (const lettering of LETTERINGS) {
      expect(setText(all, lettering).rows).toBe(letteringRows(lettering));
      for (const char of all.trim()) expect(inkWidth(setText(char, lettering))).toBeGreaterThan(0);
    }
  });

  it('drops accents and marks what it cannot draw', () => {
    expect(setText('é', 'bold')).toEqual(setText('e', 'bold'));
    expect(setText('漢', 'bold')).toEqual(setText('?', 'bold'));
  });

  it('reports what prints as something else, by the character that was typed', () => {
    const found = (text: string): [string, string][] => [...substitutions(text)];
    expect(found('Üñéé')).toEqual([
      ['Ü', 'U'],
      ['ñ', 'n'],
      ['é', 'e'],
    ]);
    expect(found('e\u0301')).toEqual([['e\u0301', 'e']]);
    expect(found('ﬁＡ')).toEqual([
      ['ﬁ', 'fi'],
      ['Ａ', 'A'],
    ]);
    expect(found('a漢b漢ß')).toEqual([
      ['漢', '?'],
      ['ß', '?'],
    ]);
    expect(found('한')).toEqual([['한', '???']]);
    expect(found('Why?\u00a0Hi')).toEqual([]);
  });

  it('accepts an empty message', () => {
    expect(setText('', 'tall').columns).toBe(0);
  });
});

describe('resizeColumns', () => {
  it('keeps the pixels both widths share', () => {
    const bitmap = randomBitmap(20, 5, 0.5);
    expect(resizeColumns(resizeColumns(bitmap, 30), 20)).toEqual(bitmap);
  });
});

describe('withLine', () => {
  const empty = createBitmap(6, 3);

  it('leaves no gap between two squares', () => {
    const drawn = withLine(empty, { column: 5, row: 2 }, { column: 0, row: 0 }, true);
    expect(print(drawn)).toEqual(['##....', '..##..', '....##']);
  });

  it('sets a single square, and clears it again', () => {
    const square = { column: 2, row: 1 };
    const drawn = withLine(empty, square, square, true);
    expect(print(drawn)).toEqual(['......', '..#...', '......']);
    expect(withLine(drawn, square, square, false)).toEqual(empty);
  });

  it('runs up to the edge when an end is off the board', () => {
    const drawn = withLine(empty, { column: 3, row: 1 }, { column: 9, row: 1 }, true);
    expect(print(drawn)).toEqual(['......', '...###', '......']);
  });
});

describe('shift', () => {
  const left = { column: -1, row: 0 };
  const right = { column: 1, row: 0 };
  const up = { column: 0, row: -1 };
  const down = { column: 0, row: 1 };
  const move = (bitmap: Bitmap, ...steps: Point[]): Bitmap | null =>
    steps.reduce<Bitmap | null>((moved, by) => moved && shift(moved, by), bitmap);

  it('comes back to the same drawing from every side', () => {
    const drawing = bitmapFromRows(['.....', '..##.', '.#...', '.....']);
    const start = trimColumns(drawing);
    expect(move(drawing, left, up, right, right, right, down, down, left, left, up)).toEqual(start);
    const loop = resizeColumns(start, 21);
    expect(move(loop, ...Array<Point>(40).fill(right), ...Array<Point>(40).fill(left))).toEqual(
      start,
    );
  });

  it('stops where a stone would leave the board, and widens it on the right', () => {
    const dot = bitmapFromRows(['#']);
    for (const by of [left, up, down]) expect(shift(dot, by)).toBeNull();
    expect(shift(dot, right)).toEqual(bitmapFromRows(['.#']));
  });

  it('has nothing to move on an empty board', () => {
    for (const by of [left, right, up, down]) expect(shift(createBitmap(3, 3), by)).toBeNull();
  });
});

describe('planLoop', () => {
  it('always closes the loop on a whole number of frames', () => {
    for (const speed of SPEEDS) {
      for (let columns = 1; columns <= 260; columns++) {
        const plan = planLoop(columns, speed);
        expect(plan.columns).toBeGreaterThanOrEqual(columns);
        expect(plan.step * plan.frames).toBe(plan.columns * PERIOD);
      }
    }
  });

  it('keeps the loop the same at every speed', () => {
    for (let columns = 1; columns <= 354; columns++) {
      const lengths = SPEEDS.map((speed) => planLoop(columns, speed).columns);
      expect(new Set(lengths).size, `for ${String(columns)} columns`).toBe(1);
    }
  });

  it('plays every message at about the same speed', () => {
    const targets = { slow: 300, normal: 600, fast: 1150 };
    for (const speed of SPEEDS) {
      // 279 columns are the widest text, 32 times W, with the widest spacing.
      for (let columns = 1; columns <= 279; columns++) {
        const { step, delay } = planLoop(columns, speed);
        const rate = (step / delay) * 100;
        const drift = Math.abs(rate / targets[speed] - 1);
        expect(drift, `${speed} at ${String(columns)} columns`).toBeLessThan(0.14);
      }
    }
  });

  it('never uses delays browsers slow down, or steps that freeze the guns', () => {
    for (const speed of SPEEDS) {
      for (let columns = 1; columns <= 354; columns++) {
        const { step, delay } = planLoop(columns, speed);
        expect(Number.isInteger(delay)).toBe(true);
        expect(delay).toBeGreaterThanOrEqual(2);
        expect(step % (PERIOD / 2)).not.toBe(0);
      }
    }
  });
});

describe('usefulGaps', () => {
  const range = { min: 2, max: 24 };
  const loopFor = (columns: number): number => planLoop(columns, 'normal').columns;

  it('lists every loop in the range exactly once', () => {
    for (let ink = 0; ink <= 330; ink++) {
      const gaps = usefulGaps(ink, range);
      const loops = gaps.map((gap) => loopFor(ink + gap));
      expect(new Set(loops).size).toBe(loops.length);
      expect(loops.length).toBeGreaterThan(1);
      // Any spacing an older link may hold belongs to the first entry at or above it.
      for (let gap = range.min; gap <= range.max; gap++) {
        const entry = gaps.find((useful) => useful >= gap);
        expect(entry).toBeDefined();
        expect(loopFor(ink + (entry ?? 0))).toBe(loopFor(ink + gap));
      }
    }
  });
});

describe('RLE', () => {
  it('survives a round trip, in lines of 70 characters or fewer', () => {
    const random = randomSource(11);
    const width = 90;
    const height = 40;
    const cells = Uint32Array.from(
      Array.from({ length: width * height }, (_, i) => i).filter(() => random() < 0.2),
    );
    const file = encodeRle(cells, width, height, ['A test']);
    const lines = file.trimEnd().split('\n');
    expect(lines.slice(0, 2)).toEqual(['#C A test', 'x = 90, y = 40, rule = B3/S23']);
    const body = lines.slice(2);
    expect(Math.max(...body.map((line) => line.length))).toBeLessThanOrEqual(70);
    expect(decodeRle(body.join('')).map(({ x, y }) => y * width + x)).toEqual([...cells]);
  });
});
