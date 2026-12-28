export type Bytes = Uint8Array<ArrayBuffer>;

/** Join byte arrays and plain lists of bytes. */
export function concat(...parts: readonly (Uint8Array | readonly number[])[]): Bytes {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A whole number as `size` bytes, the highest first. */
export function bigEndian(value: number, size: number): number[] {
  return Array.from({ length: size }, (_, i) => Math.floor(value / 256 ** (size - 1 - i)) % 256);
}

export function ascii(text: string): number[] {
  return Array.from(text, (char) => char.charCodeAt(0));
}
