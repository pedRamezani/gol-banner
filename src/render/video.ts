import type { Bytes } from './bytes';
import type { Rgb } from './color';
import { writeMp4 } from './mp4';
import type { Raster } from './raster';
import { writeWebm } from './webm';

export interface VideoOptions {
  /** The size of the frames. The video is a pixel larger where this is odd. */
  readonly width: number;
  readonly height: number;
  readonly background: Rgb;
  readonly foreground: Rgb;
  /** Hundredths of a second each frame is shown. */
  readonly delay: number;
  readonly frames: number;
  readonly draw: (frame: number) => Raster;
  readonly onProgress: (done: number) => void;
  readonly signal: AbortSignal;
}

export type Container = 'mp4' | 'webm';

export interface Video {
  readonly container: Container;
  readonly data: Bytes;
}

/** Encoded frames, ready for a container. */
export interface Track {
  readonly width: number;
  readonly height: number;
  readonly delay: number;
  readonly frames: readonly { readonly data: Uint8Array; readonly key: boolean }[];
  /** What a decoder has to know first. Only H.264 has one. */
  readonly description: Uint8Array;
}

interface Format {
  readonly container: Container;
  readonly codec: string;
}

/** H.264 levels: the name in the codec string, 16-pixel blocks per frame, and per second. */
const AVC_LEVELS = [
  ['1f', 3600, 108_000],
  ['28', 8192, 245_760],
  ['33', 36_864, 983_040],
] as const;
/** The largest picture of the last level. Beyond it, encoding takes minutes. */
const MAX_PIXELS = 36_864 * 256;
/** An upper bound: hard edges stay clean, and most of the picture does not change anyway. */
const BITS_PER_PIXEL = 0.05;
const MIN_BITRATE = 1_000_000;
const MAX_WAITING = 3;

/** Whether this browser can write videos at all. Some large ones may still be out of reach. */
export async function canEncodeVideo(): Promise<boolean> {
  return (await supported(640, 360, 4)).length > 0;
}

/**
 * Encode two-colour frames as a video, in the first format that works.
 *
 * H.264 in MP4 plays nearly everywhere, but not every browser can write it, and hardware
 * encoders stop at some size. VP9 in WebM fills in.
 */
export async function encodeVideo(options: VideoOptions): Promise<Video> {
  const { signal, delay } = options;
  // Colour is stored for every second pixel only, so encoders want even sizes.
  const width = even(options.width);
  const height = even(options.height);
  if (width * height <= MAX_PIXELS) {
    for (const format of await supported(width, height, delay)) {
      try {
        const track = await encode(options, width, height, format.codec);
        const data = format.container === 'mp4' ? writeMp4(track) : writeWebm(track);
        return { container: format.container, data };
      } catch {
        // Some encoders only notice while working that they cannot do it.
        signal.throwIfAborted();
      }
    }
  }
  throw new RangeError('No encoder takes this size');
}

async function supported(width: number, height: number, delay: number): Promise<Format[]> {
  if (!('VideoEncoder' in globalThis)) return [];
  const formats: Format[] = [];
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const level = AVC_LEVELS.find(([, perFrame, perSecond]) => {
    const fits = Math.max(width, height) / 16 <= Math.sqrt(8 * perFrame);
    return fits && blocks <= perFrame && (blocks * 100) / delay <= perSecond;
  });
  // The high profile makes smaller files. The baseline profile is there for encoders without it.
  if (level) {
    for (const profile of ['6400', '42e0']) {
      formats.push({ container: 'mp4', codec: `avc1.${profile}${level[0]}` });
    }
  }
  formats.push({ container: 'webm', codec: 'vp09.00.51.08' });
  const checked = await Promise.all(
    formats.map(async (format) => {
      const config = encoderConfig(format.codec, width, height, delay);
      const answer = await VideoEncoder.isConfigSupported(config).catch(() => null);
      return answer?.supported === true ? [format] : [];
    }),
  );
  return checked.flat();
}

function encoderConfig(
  codec: string,
  width: number,
  height: number,
  delay: number,
): VideoEncoderConfig {
  const framerate = 100 / delay;
  const bitrate = Math.max(MIN_BITRATE, Math.round(width * height * framerate * BITS_PER_PIXEL));
  return { codec, width, height, framerate, bitrate };
}

async function encode(
  options: VideoOptions,
  width: number,
  height: number,
  codec: string,
): Promise<Track> {
  const { delay, signal } = options;
  const frames: { data: Uint8Array; key: boolean }[] = [];
  const times: number[] = [];
  let description: Uint8Array = new Uint8Array();
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, key: chunk.type === 'key' });
      times.push(chunk.timestamp);
      const setup = metadata?.decoderConfig?.description;
      if (setup) description = copyBytes(setup);
    },
    error: () => {
      // This closes the encoder, so the next call on it throws.
    },
  });
  try {
    encoder.configure(encoderConfig(codec, width, height, delay));
    const paint = painter(width, height, options.foreground, options.background);
    for (let i = 0; i < options.frames; i++) {
      const frame = new VideoFrame(paint(options.draw(i)), {
        format: 'I420',
        codedWidth: width,
        codedHeight: height,
        timestamp: i * delay * 10_000,
        duration: delay * 10_000,
        colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
      });
      encoder.encode(frame, { keyFrame: i === 0 });
      frame.close();
      // Give way to newer messages, and do not pile up frames.
      do {
        await new Promise((resolve) => setTimeout(resolve));
        signal.throwIfAborted();
      } while (encoder.encodeQueueSize > MAX_WAITING);
      options.onProgress(i + 1);
    }
    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (frames.length !== options.frames) throw new Error('The encoder lost frames');
  // The files say nothing about a different order, which the high profile would allow.
  if (times.some((time, i) => time < (times[i - 1] ?? 0)))
    throw new Error('The encoder reordered frames');
  return { width, height, delay, frames, description };
}

/**
 * Turn dots into the planes of a video frame: brightness for every pixel, then two of colour
 * for every 2 × 2 pixels. Doing it here gives the same colours in every browser.
 */
export function painter(
  width: number,
  height: number,
  foreground: Rgb,
  background: Rgb,
): (raster: Raster) => Bytes {
  const on = toYuv(foreground);
  const off = toYuv(background);
  const halfWidth = width / 2;
  const pixels = width * height;
  const mixes = [1, 2].map((plane) =>
    [0, 1, 2, 3, 4].map((lit) => {
      const from = off[plane] ?? 0;
      return Math.round(from + (((on[plane] ?? 0) - from) * lit) / 4);
    }),
  );
  return (raster) => {
    const out = new Uint8Array((pixels * 3) / 2).fill(Math.round(off[0]), 0, pixels);
    const lit = new Uint8Array(pixels / 4);
    for (let y = 0; y < raster.height; y++) {
      const row = y * raster.width;
      for (let x = 0; x < raster.width; x++) {
        if (raster.dots[row + x] !== 1) continue;
        out[y * width + x] = Math.round(on[0]);
        const block = (y >> 1) * halfWidth + (x >> 1);
        lit[block] = (lit[block] ?? 0) + 1;
      }
    }
    mixes.forEach((mix, plane) => {
      const start = pixels + plane * lit.length;
      for (let i = 0; i < lit.length; i++) out[start + i] = mix[lit[i] ?? 0] ?? 0;
    });
    return out;
  };
}

/** BT.709 in limited range, which players assume when a site drops the colour tags. */
function toYuv({ r, g, b }: Rgb): readonly [y: number, u: number, v: number] {
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [
    16 + (luma * 219) / 255,
    128 + ((b - luma) / 1.8556) * (224 / 255),
    128 + ((r - luma) / 1.5748) * (224 / 255),
  ];
}

function even(size: number): number {
  return size + (size % 2);
}

function copyBytes(source: AllowSharedBufferSource): Uint8Array {
  if (!ArrayBuffer.isView(source)) return new Uint8Array(source).slice();
  return new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice();
}
