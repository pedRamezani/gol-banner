import { describe, expect, it } from 'vitest';
import { writeMp4 } from '../src/render/mp4';
import { painter, type Track } from '../src/render/video';
import { writeWebm } from '../src/render/webm';

const frame = (length: number, key = false): Track['frames'][number] => ({
  key,
  data: new Uint8Array(length).fill(length),
});

function track(frames: Track['frames'], delay = 7): Track {
  return { width: 702, height: 138, delay, frames, description: Uint8Array.of(1, 66, 224, 31) };
}

function read(data: Uint8Array, at: number, size: number): number {
  return data.subarray(at, at + size).reduce((value, byte) => value * 256 + byte, 0);
}

function name(data: Uint8Array, at: number): string {
  return String.fromCharCode(...data.subarray(at, at + 4));
}

/** The contents of the box at the end of a path like `moov/trak`, and where they start. */
function findBox(data: Uint8Array, path: string): { at: number; body: Uint8Array } {
  let [at, end] = [0, data.length];
  for (const step of path.split('/')) {
    while (at < end && name(data, at + 4) !== step) at += read(data, at, 4);
    if (at >= end) throw new Error(`No ${step} in ${path}`);
    end = at + read(data, at, 4);
    at += 8;
  }
  return { at, body: data.subarray(at, end) };
}

describe('writeMp4', () => {
  const mp4 = writeMp4(track([frame(300, true), frame(20), frame(70_000)]));
  const table = 'moov/trak/mdia/minf/stbl';

  it('points at the first picture and lists the length of each', () => {
    const start = read(findBox(mp4, `${table}/stco`).body, 8, 4);
    expect(start).toBe(findBox(mp4, 'mdat').at);
    expect(mp4[start]).toBe(300 % 256);
    const { body } = findBox(mp4, `${table}/stsz`);
    expect([8, 12, 16, 20].map((at) => read(body, at, 4))).toEqual([3, 300, 20, 70_000]);
    expect(start + 300 + 20 + 70_000).toBe(mp4.length);
  });

  it('shows every frame for exactly the delay of the GIF', () => {
    const scale = read(findBox(mp4, 'moov/trak/mdia/mdhd').body, 12, 4);
    const { body } = findBox(mp4, `${table}/stts`);
    expect(read(body, 8, 4)).toBe(3);
    expect(read(body, 12, 4) / scale).toBe(0.07);
    expect(read(findBox(mp4, 'moov/mvhd').body, 16, 4) / scale).toBe(0.21);
  });
});

interface Element {
  readonly id: number;
  readonly body: Uint8Array;
}

/** The elements side by side in a part of a WebM file. */
function elements(data: Uint8Array): Element[] {
  const found: Element[] = [];
  for (let at = 0; at < data.length;) {
    const idLength = Math.clz32(data[at] ?? 0) - 23;
    const id = read(data, at, idLength);
    at += idLength;
    const length = read(data, at + 1, 7);
    at += 8;
    found.push({ id, body: data.subarray(at, at + length) });
    at += length;
  }
  return found;
}

describe('writeWebm', () => {
  it('gives every frame its time, also past the reach of one cluster', () => {
    const count = 1000;
    const frames = Array.from({ length: count }, (_, i) => frame(3, i === 0));
    const [, segment] = elements(writeWebm(track(frames, 8)));
    const [info, , ...clusters] = elements(segment?.body ?? new Uint8Array());
    const duration = elements(info?.body ?? new Uint8Array()).find(({ id }) => id === 0x4489);
    expect(new DataView((duration?.body ?? new Uint8Array()).slice().buffer).getFloat64(0)).toBe(
      count * 80,
    );
    const times = clusters.flatMap(({ body }) => {
      const [start, ...blocks] = elements(body);
      const from = read(start?.body ?? new Uint8Array(), 0, start?.body.length ?? 0);
      return blocks.map((block) => {
        expect(block.body.length).toBe(4 + 3);
        return from + read(block.body, 1, 2);
      });
    });
    expect(times).toEqual(frames.map((_, i) => i * 80));
  });
});

describe('painter', () => {
  it('fills the extra row and column with the background and mixes colour by share', () => {
    const paint = painter(4, 2, { r: 255, g: 255, b: 255 }, { r: 0, g: 0, b: 255 });
    const planes = paint({ width: 3, height: 1, dots: Uint8Array.of(1, 1, 0) });
    expect(planes.length).toBe(4 * 2 * 1.5);
    expect([...planes.subarray(0, 8)]).toEqual([235, 235, 32, 32, 32, 32, 32, 32]);
    // Blue is at 240, white at 128. Half of the first 2 × 2 pixels are lit.
    expect([...planes.subarray(8, 10)]).toEqual([184, 240]);
  });
});
