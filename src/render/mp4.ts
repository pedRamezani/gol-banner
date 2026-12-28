import { ascii, bigEndian, concat, type Bytes } from './bytes';
import type { Track } from './video';

/** Units per second. A frame lasts whole hundredths, so its time is exact. */
const TIMESCALE = 100;
/** Show the picture as it is, neither scaled nor turned. */
const IDENTITY = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

/** Write H.264 frames as an MP4 (ISO/IEC 14496-12 and -15), with the index before the pictures. */
export function writeMp4(track: Track): Bytes {
  const type = box('ftyp', ascii('isom'), u32(0x200), ascii('isomiso2avc1mp41'));
  // The index holds the place of the pictures, and is as long whatever that place is.
  const start = type.length + index(track, 0).length + 8;
  return concat(type, index(track, start), box('mdat', ...track.frames.map(({ data }) => data)));
}

function index(track: Track, start: number): Bytes {
  const { width, height, delay, frames } = track;
  const duration = u32(frames.length * delay);
  const size = [...u16(width), ...u16(height)];
  const keys = frames.flatMap(({ key }, i) => (key ? [i + 1] : []));
  const sampleTable = box(
    'stbl',
    full('stsd', 0, u32(1), sampleEntry(track, size)),
    full('stts', 0, u32(1), u32(frames.length), u32(delay)),
    full('stss', 0, u32(keys.length), keys.flatMap(u32)),
    full('stsc', 0, u32(1), u32(1), u32(frames.length), u32(1)),
    full(
      'stsz',
      0,
      u32(0),
      u32(frames.length),
      frames.flatMap(({ data }) => u32(data.length)),
    ),
    full('stco', 0, u32(1), u32(start)),
  );
  const media = box(
    'mdia',
    full('mdhd', 0, zeros(8), u32(TIMESCALE), duration, u16(0x55c4), zeros(2)), // no language
    full('hdlr', 0, zeros(4), ascii('vide'), zeros(12), ascii('Video\0')),
    box(
      'minf',
      full('vmhd', 1, zeros(8)),
      box('dinf', full('dref', 0, u32(1), full('url ', 1))),
      sampleTable,
    ),
  );
  return box(
    'moov',
    full(
      'mvhd',
      0,
      zeros(8),
      u32(TIMESCALE),
      duration,
      u32(0x10000),
      u16(0x100),
      zeros(10),
      IDENTITY,
      zeros(24),
      u32(2),
    ),
    box(
      'trak',
      full(
        'tkhd',
        3,
        zeros(8),
        u32(1),
        zeros(4),
        duration,
        zeros(16),
        IDENTITY,
        [...u16(width), 0, 0],
        [...u16(height), 0, 0],
      ),
      media,
    ),
  );
}

function sampleEntry({ description }: Track, size: number[]): Bytes {
  return box(
    'avc1',
    zeros(6),
    u16(1),
    zeros(16),
    size,
    u32(0x480000), // 72 pixels per inch, across and down
    u32(0x480000),
    zeros(4),
    u16(1),
    zeros(32),
    u16(24),
    u16(0xffff),
    box('avcC', description),
    box('colr', ascii('nclx'), u16(1), u16(1), u16(1), [0]), // BT.709, limited range
  );
}

function box(type: string, ...parts: (Uint8Array | readonly number[])[]): Bytes {
  const length = parts.reduce((sum, part) => sum + part.length, 8);
  return concat(u32(length), ascii(type), ...parts);
}

function full(type: string, flags: number, ...parts: (Uint8Array | readonly number[])[]): Bytes {
  return box(type, u32(flags), ...parts);
}

function u16(value: number): number[] {
  return bigEndian(value, 2);
}

function u32(value: number): number[] {
  return bigEndian(value, 4);
}

function zeros(length: number): number[] {
  return new Array<number>(length).fill(0);
}
