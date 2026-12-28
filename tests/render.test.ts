import { describe, expect, it } from 'vitest';
import {
  backdrop,
  contrastRatio,
  describeContrast,
  hsvToHex,
  isHexStart,
  normalizeHex,
  parseHexColor,
  rgbToHsv,
} from '../src/render/color';
import { encodeGif } from '../src/render/gif';
import { cropRect, enlarge, rasterize, type Raster } from '../src/render/raster';
import { PHOSPHOR } from '../src/ui/presets';
import {
  DEFAULTS,
  decodeSettings,
  encodeBannerView,
  encodeSettings,
  isBannerView,
  startSettings,
  type Settings,
} from '../src/ui/settings';
import { embedCode } from '../src/ui/embed';
import { randomBitmap, randomSource } from './random';

/** Minimal GIF reader, written from the specification and not from the encoder. */
function decodeGif(data: Uint8Array): {
  width: number;
  height: number;
  frames: Uint8Array[];
  delays: number[];
  controls: number[];
} {
  const u8 = (i: number): number => data[i] ?? 0;
  const width = u8(6) | (u8(7) << 8);
  const height = u8(8) | (u8(9) << 8);
  let at = 13 + 3 * 2 ** ((u8(10) & 7) + 1);
  const frames: Uint8Array[] = [];
  const delays: number[] = [];
  /** Transparency in the lowest bit, the disposal method above bit 1. */
  const controls: number[] = [];
  const blocks = (): number[] => {
    const out: number[] = [];
    for (let size = u8(at++); size > 0; size = u8(at++)) {
      out.push(...data.subarray(at, at + size));
      at += size;
    }
    return out;
  };
  for (;;) {
    const marker = u8(at++);
    if (marker === 0x3b) return { width, height, frames, delays, controls };
    if (marker === 0x21) {
      const label = u8(at++);
      const [control = 0, low = 0, high = 0] = blocks();
      if (label !== 0xf9) continue;
      delays.push(low | (high << 8));
      controls.push(control);
      continue;
    }
    if (marker !== 0x2c) throw new Error(`Unexpected byte ${String(marker)}`);
    at += 9;
    const minimum = u8(at++);
    frames.push(unpack(blocks(), minimum));
  }
}

function unpack(bytes: number[], minimum: number): Uint8Array {
  const clear = 1 << minimum;
  const out: number[] = [];
  let size = minimum + 1;
  let table: number[][] = [];
  let previous: number[] | null = null;
  let bit = 0;
  for (;;) {
    let code = 0;
    for (let i = 0; i < size; i++, bit++) code |= (((bytes[bit >> 3] ?? 0) >> (bit & 7)) & 1) << i;
    if (code === clear) {
      table = Array.from({ length: clear + 2 }, (_, i) => [i]);
      size = minimum + 1;
      previous = null;
      continue;
    }
    if (code === clear + 1) return Uint8Array.from(out);
    let entry = table[code];
    if (!entry) {
      if (!previous || code !== table.length) throw new Error('Corrupt LZW data');
      entry = [...previous, previous[0] ?? 0];
    }
    out.push(...entry);
    if (previous && table.length < 4096) table.push([...previous, entry[0] ?? 0]);
    if (table.length === 1 << size && size < 12) size++;
    previous = entry;
  }
}

describe('encodeGif', () => {
  it.each([
    ['tiny', 1, 1, 0.5],
    ['sparse', 300, 90, 0.03],
    ['noisy enough to refill the code table', 400, 300, 0.5],
    ['blank', 200, 50, 0],
  ])('can be decoded again: %s', (_, width, height, density) => {
    const random = randomSource(5);
    const frames: Raster[] = Array.from({ length: 2 }, () => ({
      width,
      height,
      dots: Uint8Array.from({ length: width * height }, () => (random() < density ? 1 : 0)),
    }));
    const black = { r: 0, g: 0, b: 0 };
    const gif = encodeGif(frames, {
      width,
      height,
      background: black,
      foreground: { r: 255, g: 255, b: 255 },
      delay: 4,
    });
    const decoded = decodeGif(gif);
    expect([decoded.width, decoded.height]).toEqual([width, height]);
    expect(decoded.frames).toEqual(frames.map((frame) => frame.dots));
    expect(decoded.delays).toEqual([4, 4]);
  });

  it('wipes each frame before the next one only when the background is transparent', () => {
    const color = { r: 1, g: 2, b: 3 };
    const options = { width: 1, height: 1, background: color, foreground: color, delay: 4 };
    const frame = { width: 1, height: 1, dots: Uint8Array.of(1) };
    const controls = (transparent: boolean): number[] =>
      decodeGif(encodeGif([frame, frame], { ...options, transparent })).controls;
    expect(controls(false)).toEqual([0, 0]);
    expect(controls(true)).toEqual([0b1001, 0b1001]);
  });

  it('survives every small length, where the code size changes at the end', () => {
    const random = randomSource(9);
    for (let width = 1; width <= 600; width++) {
      const dots = Uint8Array.from({ length: width }, () => (random() < 0.5 ? 1 : 0));
      const color = { r: 1, g: 2, b: 3 };
      const gif = encodeGif([{ width, height: 1, dots }], {
        width,
        height: 1,
        background: color,
        foreground: color,
        delay: 4,
      });
      expect(decodeGif(gif).frames[0]).toEqual(dots);
    }
  });
});

describe('rasterize', () => {
  it('lights a dot when any cell under it is alive, inside the crop only', () => {
    const cells = Uint32Array.from([0, 3 * 16 + 9, 9 * 16 + 1]);
    const raster = rasterize(cells, 16, { x: 0, y: 0, width: 16, height: 8 }, 8);
    expect(raster).toEqual({ width: 2, height: 1, dots: Uint8Array.from([1, 1]) });
    expect(enlarge(raster, 2)).toEqual({
      width: 4,
      height: 2,
      dots: Uint8Array.from([1, 1, 1, 1, 1, 1, 1, 1]),
    });
  });

  it('never crops past the field', () => {
    const field = { width: 100, height: 50, tape: { top: 10, bottom: 40, right: 60 } };
    expect(cropRect(field, 'trimmed')).toEqual({ x: 0, y: 0, width: 100, height: 50 });
    expect(cropRect(field, 'tape')).toEqual({ x: 0, y: 0, width: 60, height: 50 });
  });
});

describe('settings in the URL', () => {
  it('asks for the banner alone without touching the settings', () => {
    const settings: Settings = { ...DEFAULTS, text: 'view=banner', gap: 12 };
    const link = `#${encodeBannerView(settings)}`;
    expect(isBannerView(link)).toBe(true);
    expect(decodeSettings(link)).toEqual(settings);
    expect(startSettings('#view=banner', true)).toEqual(DEFAULTS);
    for (const other of ['', '#view=', '#view=editor', `#${encodeSettings(settings)}`]) {
      expect(isBannerView(other)).toBe(false);
    }
  });

  it('escapes the embed code, so a message cannot add to the page around it', () => {
    const url = 'https://example.com/#text=a&view=banner';
    const code = embedCode(url, '"><script>&', { width: 300, height: 100 });
    expect(code).toContain('src="https://example.com/#text=a&amp;view=banner"');
    expect(code).toContain('title="&quot;&gt;&lt;script&gt;&amp;"');
    expect(code).toContain('aspect-ratio: 300 / 100');
  });

  it('holds only the text for the defaults', () => {
    expect(encodeSettings(DEFAULTS)).toBe('text=Hello+Life');
    expect(decodeSettings('')).toEqual(DEFAULTS);
  });

  it('starts with a readable tape on narrow screens, and only without a link', () => {
    const start = startSettings('', true);
    expect(start).toEqual({ ...DEFAULTS, palette: PHOSPHOR, crop: 'tape', tapeColumns: 45 });
    expect(startSettings('', false)).toEqual({ ...DEFAULTS, palette: PHOSPHOR });
    for (const settings of [DEFAULTS, start]) {
      const link = `#${encodeSettings(settings)}`;
      expect(startSettings(link, true)).toEqual(settings);
      expect(startSettings(link, false)).toEqual(settings);
    }
    expect(startSettings('#cells=112233', true).crop).toBe(DEFAULTS.crop);
  });

  it('survives a round trip, drawing included', () => {
    const settings: Settings = {
      text: 'a&b=#ü',
      lettering: 'light',
      gap: 12,
      tapeColumns: 45,
      galaxies: false,
      speed: 'fast',
      crop: 'tape',
      cellsPerDot: 4,
      scale: 3,
      palette: { cells: '#abcdef', background: '#012345' },
      drawing: randomBitmap(133, 10, 0.4),
    };
    expect(decodeSettings(`#${encodeSettings(settings)}`)).toEqual(settings);
  });

  it('knows a banner without a background, but no cells without a colour', () => {
    const palette = { cells: '#ffffff', background: null };
    const link = encodeSettings({ ...DEFAULTS, palette });
    expect(link).toContain('paper=none');
    expect(decodeSettings(link).palette).toEqual(palette);
    expect(decodeSettings('#cells=none').palette).toEqual(DEFAULTS.palette);
  });

  it('ignores nonsense', () => {
    const broken = '#type=x&gap=-4&tape=9999&zoom=7&cells=zz&pixels=9999.1';
    expect(decodeSettings(broken)).toEqual({ ...DEFAULTS, tapeColumns: 160 });
    expect(decodeSettings('#pixels=5.zz').drawing).toBeNull();
  });
});

describe('colours', () => {
  it('survives the trip through hue, saturation and value', () => {
    const steps = ['00', '15', '33', '80', 'c8', 'ff'];
    for (const r of steps) {
      for (const g of steps) {
        for (const b of steps) {
          const color = `#${r}${g}${b}`;
          expect(hsvToHex(rgbToHsv(parseHexColor(color)))).toBe(color);
        }
      }
    }
  });

  it('reads the hex values people type', () => {
    expect(['#ABC', 'abcdef', ' #012345 ', '12', 'zzzzzz'].map(normalizeHex)).toEqual([
      '#aabbcc',
      '#abcdef',
      '#012345',
      null,
      null,
    ]);
  });

  it('warns about cells that hardly show on their background', () => {
    const warning = (cells: string, background: string): string =>
      describeContrast({ cells, background });
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(describeContrast(DEFAULTS.palette)).toBe('');
    expect(warning('#ffffff', '#ffffff')).toContain('same colour');
    expect(warning('#f7f6f0', '#ffffff')).toContain('little contrast');
    expect(warning('#ffffff', '#f7f6f0')).toBe(warning('#f7f6f0', '#ffffff'));
  });

  it('leaves cells without a background alone, and picks one they show on', () => {
    for (const cells of ['#ffffff', '#f5d327', '#333333', '#000000']) {
      expect(describeContrast({ cells, background: null })).toBe('');
      expect(contrastRatio(cells, backdrop(cells))).toBeGreaterThan(3);
    }
    expect(backdrop('#333333')).toBe('#ffffff');
  });

  it('tells an unfinished hex value from one that can never be valid', () => {
    for (const value of ['', '#', 'd8', '#D8B5', ' d8b56d ']) {
      expect(isHexStart(value), value).toBe(true);
    }
    for (const value of ['zzz', 'd8g', '##d8', 'd8#', 'd8b56d1']) {
      expect(isHexStart(value), value).toBe(false);
    }
  });
});
