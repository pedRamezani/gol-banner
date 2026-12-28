import { ascii, bigEndian, concat, type Bytes } from './bytes';
import type { Track } from './video';

/** Block times are 16 bit and count milliseconds from their cluster, so clusters stay short. */
const CLUSTER_MS = 5000;

/** Write VP9 frames as a WebM file (RFC 8794 and RFC 9559). */
export function writeWebm({ width, height, delay, frames }: Track): Bytes {
  const frameMs = delay * 10;
  const header = element(
    0x1a45dfa3,
    uint(0x4286, 1),
    uint(0x42f7, 1),
    uint(0x42f2, 4),
    uint(0x42f3, 8),
    element(0x4282, ascii('webm')),
    uint(0x4287, 2),
    uint(0x4285, 2),
  );
  const info = element(
    0x1549a966,
    uint(0x2ad7b1, 1_000_000), // times in milliseconds
    element(0x4489, float(frames.length * frameMs)),
    element(0x4d80, ascii('GoL Banner')),
    element(0x5741, ascii('GoL Banner')),
  );
  const track = element(
    0xae,
    uint(0xd7, 1),
    uint(0x73c5, 1),
    uint(0x83, 1), // video
    uint(0x9c, 0),
    uint(0x23e383, frameMs * 1_000_000), // how long each frame lasts, the last one too
    element(0x86, ascii('V_VP9')),
    element(
      0xe0,
      uint(0xb0, width),
      uint(0xba, height),
      // BT.709, limited range
      element(0x55b0, uint(0x55b1, 1), uint(0x55b9, 1), uint(0x55ba, 1), uint(0x55bb, 1)),
    ),
  );
  const perCluster = Math.floor(CLUSTER_MS / frameMs);
  const clusters: Bytes[] = [];
  for (let first = 0; first < frames.length; first += perCluster) {
    const blocks = frames
      .slice(first, first + perCluster)
      .map(({ data, key }, i) =>
        element(0xa3, [0x81, ...bigEndian(i * frameMs, 2), key ? 0x80 : 0], data),
      );
    clusters.push(element(0x1f43b675, uint(0xe7, first * frameMs), ...blocks));
  }
  return concat(header, element(0x18538067, info, element(0x1654ae6b, track), ...clusters));
}

function element(id: number, ...parts: (Uint8Array | readonly number[])[]): Bytes {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  // Always eight bytes for the length: a leading 1 bit, then 56 bits of which 48 are enough.
  return concat(bigEndian(id, byteLength(id)), [1, 0], bigEndian(length, 6), ...parts);
}

function uint(id: number, value: number): Bytes {
  return element(id, bigEndian(value, byteLength(value)));
}

function float(value: number): Bytes {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value);
  return bytes;
}

function byteLength(value: number): number {
  let length = 1;
  while (value >= 256 ** length) length++;
  return length;
}
