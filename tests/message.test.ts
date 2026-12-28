import { describe, expect, it } from 'vitest';
import { decodeRle, encodeRle } from '../src/life/rle';
import {
  createBitmap,
  getPixel,
  inkWidth,
  resizeColumns,
  withLine,
  type Bitmap,
} from '../src/ticker/bitmap';
import { LETTERINGS, letteringRows, setText, unsupportedCharacters } from '../src/ticker/font';
import { PERIOD } from '../src/ticker/machine';
import { planLoop, SPEEDS } from '../src/ticker/plan';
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
    expect(unsupportedCharacters(all)).toEqual([]);
    for (const lettering of LETTERINGS) {
      expect(setText(all, lettering).rows).toBe(letteringRows(lettering));
      for (const char of all.trim()) expect(inkWidth(setText(char, lettering))).toBeGreaterThan(0);
    }
  });

  it('drops accents and marks what it cannot draw', () => {
    expect(setText('é', 'bold')).toEqual(setText('e', 'bold'));
    expect(unsupportedCharacters('a漢b漢')).toEqual(['漢']);
    expect(setText('漢', 'bold')).toEqual(setText('?', 'bold'));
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
