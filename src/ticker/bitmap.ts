/** The message as pixels: what one full turn of the ticker prints. */
export interface Bitmap {
  readonly columns: number;
  readonly rows: number;
  /** Row-major, 1 where a pixel is lit. */
  readonly bits: Uint8Array;
}

export function createBitmap(columns: number, rows: number): Bitmap {
  return { columns, rows, bits: new Uint8Array(columns * rows) };
}

export function getPixel(bitmap: Bitmap, column: number, row: number): boolean {
  return bitmap.bits[row * bitmap.columns + column] === 1;
}

export function withPixel(bitmap: Bitmap, column: number, row: number, lit: boolean): Bitmap {
  const bits = bitmap.bits.slice();
  bits[row * bitmap.columns + column] = lit ? 1 : 0;
  return { ...bitmap, bits };
}

/** Rows of `#` (lit) and anything else (dark), one string per row. */
export function bitmapFromRows(rows: readonly string[]): Bitmap {
  const columns = Math.max(0, ...rows.map((row) => row.length));
  const bitmap = createBitmap(columns, rows.length);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '#') bitmap.bits[y * columns + x] = 1;
  });
  return bitmap;
}

/** Copy of the bitmap with its width changed; new columns are dark, on the right. */
export function resizeColumns(bitmap: Bitmap, columns: number): Bitmap {
  if (columns === bitmap.columns) return bitmap;
  const out = createBitmap(columns, bitmap.rows);
  const shared = Math.min(columns, bitmap.columns);
  for (let y = 0; y < bitmap.rows; y++) {
    const start = y * bitmap.columns;
    out.bits.set(bitmap.bits.subarray(start, start + shared), y * columns);
  }
  return out;
}

/** Width up to and including the last lit column. */
export function inkWidth(bitmap: Bitmap): number {
  for (let x = bitmap.columns - 1; x >= 0; x--) {
    for (let y = 0; y < bitmap.rows; y++) if (getPixel(bitmap, x, y)) return x + 1;
  }
  return 0;
}
