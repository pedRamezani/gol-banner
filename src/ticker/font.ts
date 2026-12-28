import { createBitmap, type Bitmap } from './bitmap';

export const LETTERINGS = ['tall', 'bold', 'light'] as const;
export type Lettering = (typeof LETTERINGS)[number];

const FIRST_CODE = 0x20;
const GLYPH_COLUMNS = 5;
const SPACE_COLUMNS = 3;

/** Printable ASCII, five column bytes per glyph, least significant bit on top. */
const GLYPHS =
  '0000000000 00005f0000 0007000700 147f147f14 242a7f2a12 2313086462 3649562050 0000070000 ' +
  '001c224100 0041221c00 2a1c7f1c2a 08083e0808 0050300000 0808080808 0060600000 2010080402 ' +
  '3e5149453e 00427f4000 4261514946 2141454b31 1814127f10 2745454539 3c4a494930 0171090503 ' +
  '3649494936 064949291e 0036360000 0056360000 0814224100 1414141414 0041221408 0201510906 ' +
  '324979413e 7e1111117e 7f49494936 3e41414122 7f4141221c 7f49494941 7f09090901 3e41495a3a ' +
  '7f0808087f 00417f4100 2040413f01 7f08142241 7f40404040 7f020c027f 7f0408107f 3e4141413e ' +
  '7f09090906 3e4151215e 7f09192946 4649494931 01017f0101 3f4040403f 1f2040201f 3f4038403f ' +
  '6314081463 0708700807 6151494543 007f414100 0204081020 0041417f00 0402010204 4040404040 ' +
  '0001020400 2054545478 7f48444438 3844444420 384444487f 3854545418 087e090102 0c5252523e ' +
  '7f08040478 00447d4000 2040443d00 7f10284400 00417f4000 7c04180478 7c08040478 3844444438 ' +
  '7c14141408 081414187c 7c08040408 4854545420 043f444020 3c4040207c 1c2040201c 3c4030403c ' +
  '4428102844 0c5050503c 4464544c44 0008364100 00007f0000 0041360800 0201020402';

const FONT: readonly (readonly number[])[] = GLYPHS.split(' ').map((hex) =>
  Array.from({ length: GLYPH_COLUMNS }, (_, i) => Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)),
);

/** Which of the seven drawn rows each output row repeats. */
const ROW_MAP: Readonly<Record<Lettering, readonly number[]>> = {
  light: [0, 1, 2, 3, 4, 5, 6],
  bold: [0, 1, 2, 3, 4, 5, 6],
  tall: [0, 1, 1, 2, 3, 3, 4, 5, 5, 6],
};

export function letteringRows(lettering: Lettering): number {
  return ROW_MAP[lettering].length;
}

/** Characters the lettering cannot draw, once accents have been dropped. */
export function unsupportedCharacters(text: string): string[] {
  return [...new Set(Array.from(simplify(text)).filter((char) => glyphFor(char) === undefined))];
}

/** Set `text` on a bitmap exactly as wide as its ink. Unknown characters become `?`. */
export function setText(text: string, lettering: Lettering): Bitmap {
  const columns: number[] = [];
  for (const char of simplify(text)) {
    const glyph = glyphFor(char) ?? glyphFor('?') ?? [];
    if (columns.length > 0) columns.push(0);
    columns.push(...(lettering === 'light' ? glyph : embolden(glyph)));
  }
  const rowMap = ROW_MAP[lettering];
  const bitmap = createBitmap(columns.length, rowMap.length);
  columns.forEach((bits, x) => {
    rowMap.forEach((source, y) => {
      if ((bits >> source) & 1) bitmap.bits[y * columns.length + x] = 1;
    });
  });
  return bitmap;
}

function simplify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .replace(/\s/gu, ' ');
}

function glyphFor(char: string): readonly number[] | undefined {
  if (char === ' ') return new Array<number>(SPACE_COLUMNS).fill(0);
  const glyph = FONT[(char.codePointAt(0) ?? 0) - FIRST_CODE];
  if (glyph === undefined) return undefined;
  const first = glyph.findIndex((bits) => bits !== 0);
  const last = glyph.findLastIndex((bits) => bits !== 0);
  return glyph.slice(first, last + 1);
}

/** Double-strike: every pixel also lights the one to its right. */
function embolden(glyph: readonly number[]): number[] {
  return [...glyph, 0].map((bits, i) => bits | (glyph[i - 1] ?? 0));
}
