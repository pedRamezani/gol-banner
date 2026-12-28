import { bitmapFromRows, type Bitmap } from './bitmap';
import { BOLD_ART, LIGHT_ART, TALL_ART } from './glyphs';

export const LETTERINGS = ['tall', 'bold', 'light'] as const;
export type Lettering = (typeof LETTERINGS)[number];

/** Rows of `#` and `.`, all of one length. */
type Glyph = readonly string[];

interface Face {
  readonly rows: number;
  readonly glyphs: ReadonlyMap<string, Glyph>;
}

const FIRST_CODE = 0x21;

const FACES: Readonly<Record<Lettering, Face>> = {
  tall: readFace(TALL_ART, 4),
  bold: readFace(BOLD_ART, 4),
  light: readFace(LIGHT_ART, 3),
};

export function letteringRows(lettering: Lettering): number {
  return FACES[lettering].rows;
}

/** Characters that print as something else, each with what prints in its place. */
export function substitutions(text: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const { segment } of new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)) {
    const printed = printable(segment);
    if (printed.trim() !== '' && printed !== segment) found.set(segment, printed);
  }
  return found;
}

/** Set `text` with one dark column between characters. Unknown ones become `?`. */
export function setText(text: string, lettering: Lettering): Bitmap {
  const { rows, glyphs } = FACES[lettering];
  const line = Array.from(printable(text), (char) => glyphs.get(char) ?? []);
  return bitmapFromRows(
    Array.from({ length: rows }, (_, y) => line.map((glyph) => glyph[y] ?? '').join('.')),
  );
}

/** The text in characters that have a glyph. All faces draw the same ones. */
function printable(text: string): string {
  const simple = text
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .replace(/\s/gu, ' ');
  return Array.from(simple, (char) => (FACES.light.glyphs.has(char) ? char : '?')).join('');
}

function readFace(art: string, spaceColumns: number): Face {
  const bands = art
    .trim()
    .split('\n\n')
    .map((band) => band.split('\n').map((line) => line.split(' ')));
  const rows = bands[0]?.length ?? 0;
  const glyphs = new Map<string, Glyph>([
    [' ', new Array<string>(rows).fill('.'.repeat(spaceColumns))],
  ]);
  for (const band of bands) {
    for (let i = 0; i < (band[0]?.length ?? 0); i++) {
      const char = String.fromCharCode(FIRST_CODE + glyphs.size - 1);
      glyphs.set(
        char,
        band.map((line) => line[i] ?? ''),
      );
    }
  }
  return { rows, glyphs };
}
