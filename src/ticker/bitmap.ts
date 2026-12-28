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

/** A square of the bitmap. */
export interface Point {
  readonly column: number;
  readonly row: number;
}

/** Copy of the bitmap with a straight line of pixels set. Leaves out what falls off the edges. */
export function withLine(bitmap: Bitmap, from: Point, to: Point, lit: boolean): Bitmap {
  const bits = bitmap.bits.slice();
  const across = to.column - from.column;
  const down = to.row - from.row;
  const steps = Math.max(Math.abs(across), Math.abs(down));
  for (let step = 0; step <= steps; step++) {
    const part = steps === 0 ? 0 : step / steps;
    const column = from.column + Math.round(across * part);
    const row = from.row + Math.round(down * part);
    if (hasSquare(bitmap, { column, row })) bits[row * bitmap.columns + column] = lit ? 1 : 0;
  }
  return { ...bitmap, bits };
}

export function hasSquare(bitmap: Bitmap, { column, row }: Point): boolean {
  return column >= 0 && row >= 0 && column < bitmap.columns && row < bitmap.rows;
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

/** Copy of the bitmap without the dark columns on the right, but at least one column wide. */
export function trimColumns(bitmap: Bitmap): Bitmap {
  return resizeColumns(bitmap, Math.max(1, inkWidth(bitmap)));
}

/**
 * The lit pixels moved by some columns and rows, trimmed on the right. Grows to the right as
 * needed. Null if there is nothing to move or a pixel would fall off another edge.
 */
export function shift(bitmap: Bitmap, by: Point): Bitmap | null {
  const ink = inkWidth(bitmap);
  const columns = ink + by.column;
  if (ink === 0 || columns < 1) return null;
  const out = createBitmap(columns, bitmap.rows);
  for (let y = 0; y < bitmap.rows; y++) {
    for (let x = 0; x < bitmap.columns; x++) {
      if (!getPixel(bitmap, x, y)) continue;
      const to = { column: x + by.column, row: y + by.row };
      if (!hasSquare(out, to)) return null;
      out.bits[to.row * columns + to.column] = 1;
    }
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
