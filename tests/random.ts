import { createBitmap, type Bitmap } from '../src/ticker/bitmap';

/** Small seeded generator, so a failing case can be run again. */
export function randomSource(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

export function randomBitmap(columns: number, rows: number, density: number, seed = 7): Bitmap {
  const random = randomSource(seed);
  const bitmap = createBitmap(columns, rows);
  for (let i = 0; i < bitmap.bits.length; i++) bitmap.bits[i] = random() < density ? 1 : 0;
  return bitmap;
}
