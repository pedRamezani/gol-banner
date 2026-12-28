/**
 * Bit-packed Conway's Life (B3/S23) on a finite field with a dead border.
 *
 * 32 cells per word, neighbours counted with bitwise adders. Every row keeps the
 * span of words that can be alive, so the mostly empty ticker fields stay cheap.
 */
export class Field {
  readonly width: number;
  readonly height: number;
  generation = 0;

  readonly #stride: number;
  #words: Uint32Array;
  #next: Uint32Array;
  /** First and last live word per row; first > last means the row is empty. */
  #first: Int32Array;
  #last: Int32Array;
  #nextFirst: Int32Array;
  #nextLast: Int32Array;

  constructor(width: number, height: number) {
    // One spare word on each side and one spare row above and below, always dead.
    this.width = width;
    this.height = height;
    this.#stride = Math.ceil(width / 32) + 2;
    const size = this.#stride * (height + 2);
    this.#words = new Uint32Array(size);
    this.#next = new Uint32Array(size);
    this.#first = new Int32Array(height + 2).fill(this.#stride);
    this.#last = new Int32Array(height + 2).fill(-1);
    this.#nextFirst = this.#first.slice();
    this.#nextLast = this.#last.slice();
  }

  /** A field with these live cells, given as `cells()` returns them. */
  static from(cells: Uint32Array, width: number, height: number): Field {
    const field = new Field(width, height);
    for (const cell of cells) field.set(cell % width, Math.floor(cell / width));
    return field;
  }

  set(x: number, y: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) {
      throw new RangeError(`Cell ${String(x)},${String(y)} is outside the field`);
    }
    const word = (x >>> 5) + 1;
    const row = y + 1;
    const index = row * this.#stride + word;
    this.#words[index] = at(this.#words, index) | (1 << (x & 31));
    this.#first[row] = Math.min(at(this.#first, row), word);
    this.#last[row] = Math.max(at(this.#last, row), word);
  }

  step(generations = 1): void {
    for (let i = 0; i < generations; i++) this.#stepOnce();
  }

  /** Live cells as `y * width + x`, in ascending order. */
  cells(): Uint32Array {
    const out: number[] = [];
    for (let row = 1; row <= this.height; row++) {
      const last = at(this.#last, row);
      for (let w = at(this.#first, row); w <= last; w++) {
        let bits = at(this.#words, row * this.#stride + w);
        const base = (row - 1) * this.width + (w - 1) * 32;
        while (bits !== 0) {
          const low = bits & -bits;
          out.push(base + 31 - Math.clz32(low));
          bits ^= low;
        }
      }
    }
    return Uint32Array.from(out);
  }

  #stepOnce(): void {
    const { height, width } = this;
    const stride = this.#stride;
    const src = this.#words;
    const dst = this.#next;
    const maxWord = stride - 2;
    const lastMask = (width & 31) === 0 ? 0xffffffff : (1 << (width & 31)) - 1;

    for (let row = 1; row <= height; row++) {
      const start = row * stride;
      const from = Math.max(
        1,
        Math.min(at(this.#first, row - 1), at(this.#first, row), at(this.#first, row + 1)) - 1,
      );
      const to = Math.min(
        maxWord,
        Math.max(at(this.#last, row - 1), at(this.#last, row), at(this.#last, row + 1)) + 1,
      );
      // `dst` holds the state from two generations ago: wipe what it had here.
      const staleLast = at(this.#nextLast, row);
      for (let w = at(this.#nextFirst, row); w <= staleLast; w++) dst[start + w] = 0;

      let first = stride;
      let last = -1;
      if (from <= to) {
        let i = start + from;
        let a0 = at(src, i - stride - 1);
        let c0 = at(src, i - 1);
        let b0 = at(src, i + stride - 1);
        let a1 = at(src, i - stride);
        let c1 = at(src, i);
        let b1 = at(src, i + stride);
        for (let w = from; w <= to; w++, i++) {
          const a2 = at(src, i - stride + 1);
          const c2 = at(src, i + 1);
          const b2 = at(src, i + stride + 1);
          if ((a0 | c0 | b0 | a1 | c1 | b1 | a2 | c2 | b2) !== 0) {
            const aw = (a1 << 1) | (a0 >>> 31);
            const ae = (a1 >>> 1) | (a2 << 31);
            const cw = (c1 << 1) | (c0 >>> 31);
            const ce = (c1 >>> 1) | (c2 << 31);
            const bw = (b1 << 1) | (b0 >>> 31);
            const be = (b1 >>> 1) | (b2 << 31);
            const sa = aw ^ a1 ^ ae;
            const ca = (aw & a1) | (ae & (aw ^ a1));
            const sb = bw ^ b1 ^ be;
            const cb = (bw & b1) | (be & (bw ^ b1));
            const sc = cw ^ ce;
            const cc = cw & ce;
            const ones = sa ^ sb ^ sc;
            const co = (sa & sb) | (sc & (sa ^ sb));
            // Alive when exactly one of the four "twos" is set (2 or 3 neighbours).
            const oneTwo = (ca ^ cb ^ cc ^ co) & ~((ca & cb) | (cc & co));
            let alive = oneTwo & (ones | c1);
            if (w === maxWord) alive &= lastMask;
            if (alive !== 0) {
              dst[i] = alive;
              if (first === stride) first = w;
              last = w;
            }
          }
          a0 = a1;
          a1 = a2;
          c0 = c1;
          c1 = c2;
          b0 = b1;
          b1 = b2;
        }
      }
      this.#nextFirst[row] = first;
      this.#nextLast[row] = last;
    }

    [this.#words, this.#next] = [this.#next, this.#words];
    [this.#first, this.#nextFirst] = [this.#nextFirst, this.#first];
    [this.#last, this.#nextLast] = [this.#nextLast, this.#last];
    this.generation++;
  }
}

/** Indexed read for typed arrays; indices above are in range by construction. */
function at(array: Uint32Array | Int32Array, index: number): number {
  return array[index] as number;
}
