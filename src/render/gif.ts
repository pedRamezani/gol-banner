import type { Rgb } from './color';
import type { Raster } from './raster';

export interface GifOptions {
  readonly width: number;
  readonly height: number;
  readonly background: Rgb;
  readonly foreground: Rgb;
  /** Leave the background out. Programs that cannot do that show its colour. */
  readonly transparent?: boolean;
  /** Hundredths of a second each frame is shown. */
  readonly delay: number;
}

const MIN_CODE_SIZE = 2;
const CLEAR = 1 << MIN_CODE_SIZE;
const END = CLEAR + 1;
const MAX_CODES = 4096;

/** Encode two-colour frames as an endlessly looping GIF89a. */
export function encodeGif(frames: Iterable<Raster>, options: GifOptions): Uint8Array<ArrayBuffer> {
  const out = new ByteWriter();
  const { width, height, background, foreground, delay } = options;
  // Transparent dots cover nothing, so each frame has to be wiped (disposal method 2) before the
  // next one is drawn.
  const control = options.transparent ? (2 << 2) | 1 : 0;
  out.ascii('GIF89a');
  out.uint16(width);
  out.uint16(height);
  out.bytes(0x80, 0, 0); // a global table of two colours
  out.bytes(background.r, background.g, background.b);
  out.bytes(foreground.r, foreground.g, foreground.b);
  out.bytes(0x21, 0xff, 11);
  out.ascii('NETSCAPE2.0');
  out.bytes(3, 1, 0, 0, 0);
  for (const frame of frames) {
    if (frame.width !== width || frame.height !== height) {
      throw new RangeError('Every frame must match the size of the GIF');
    }
    out.bytes(0x21, 0xf9, 4, control);
    out.uint16(delay);
    out.bytes(0, 0); // background dots are the transparent ones, if any
    out.bytes(0x2c, 0, 0, 0, 0);
    out.uint16(width);
    out.uint16(height);
    out.bytes(0, MIN_CODE_SIZE);
    writeLzw(out, frame.dots);
  }
  out.bytes(0x3b);
  return out.finish();
}

function writeLzw(out: ByteWriter, dots: Uint8Array): void {
  const block = new Uint8Array(255);
  let blockLength = 0;
  let buffer = 0;
  let bufferBits = 0;
  const flushBlock = (): void => {
    if (blockLength === 0) return;
    out.bytes(blockLength);
    out.append(block.subarray(0, blockLength));
    blockLength = 0;
  };
  const pushByte = (value: number): void => {
    block[blockLength++] = value;
    if (blockLength === 255) flushBlock();
  };
  let codeSize = MIN_CODE_SIZE + 1;
  const pushCode = (code: number): void => {
    buffer |= code << bufferBits;
    bufferBits += codeSize;
    while (bufferBits >= 8) {
      pushByte(buffer & 255);
      buffer >>>= 8;
      bufferBits -= 8;
    }
  };

  // children[code * 2 + dot] is the code for "code's string, then dot"; 0 is unset.
  const children = new Uint16Array(MAX_CODES * 2);
  let nextCode = END + 1;
  pushCode(CLEAR);
  let prefix = dots[0] ?? 0;
  for (let i = 1; i < dots.length; i++) {
    const dot = dots[i] ?? 0;
    const slot = prefix * 2 + dot;
    const known = children[slot] ?? 0;
    if (known !== 0) {
      prefix = known;
      continue;
    }
    pushCode(prefix);
    if (nextCode < MAX_CODES) {
      children[slot] = nextCode;
      // The decoder runs one entry behind, so it widens one code later.
      if (nextCode === 1 << codeSize) codeSize++;
      nextCode++;
    } else {
      pushCode(CLEAR);
      children.fill(0);
      nextCode = END + 1;
      codeSize = MIN_CODE_SIZE + 1;
    }
    prefix = dot;
  }
  pushCode(prefix);
  if (nextCode === 1 << codeSize && codeSize < 12) codeSize++;
  pushCode(END);
  if (bufferBits > 0) pushByte(buffer & 255);
  flushBlock();
  out.bytes(0);
}

class ByteWriter {
  #data = new Uint8Array(1 << 16);
  #length = 0;

  bytes(...values: number[]): void {
    this.#reserve(values.length);
    for (const value of values) this.#data[this.#length++] = value;
  }

  uint16(value: number): void {
    this.bytes(value & 255, value >> 8);
  }

  ascii(text: string): void {
    this.bytes(...Array.from(text, (char) => char.charCodeAt(0)));
  }

  append(data: Uint8Array): void {
    this.#reserve(data.length);
    this.#data.set(data, this.#length);
    this.#length += data.length;
  }

  finish(): Uint8Array<ArrayBuffer> {
    return this.#data.slice(0, this.#length);
  }

  #reserve(extra: number): void {
    if (this.#length + extra <= this.#data.length) return;
    const grown = new Uint8Array(Math.max(this.#data.length * 2, this.#length + extra));
    grown.set(this.#data);
    this.#data = grown;
  }
}
