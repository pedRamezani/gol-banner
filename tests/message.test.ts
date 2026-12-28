import { describe, expect, it } from 'vitest';
import { decodeRle, encodeRle } from '../src/life/rle';
import { getPixel, inkWidth, resizeColumns, type Bitmap } from '../src/ticker/bitmap';
import { LETTERINGS, letteringRows, setText, substitutions } from '../src/ticker/font';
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
