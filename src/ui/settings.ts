import { bitmapFromRows, createBitmap, getPixel, type Bitmap } from '../ticker/bitmap';
import { LETTERINGS, type Lettering } from '../ticker/font';
import { SPEEDS, type Speed } from '../ticker/plan';
import { isHexColor, type Palette } from '../render/color';
import { CROPS, type Crop } from '../render/raster';
import { PHOSPHOR } from './presets';

export const MAX_TEXT = 32;
export const GAP = { min: 2, max: 24 } as const;
export const TAPE = { min: 30, max: 160 } as const;
export const ZOOMS = [8, 4, 2] as const;
export const SCALES = [1, 2, 3] as const;
export const MAX_DRAWING = { columns: 330, rows: 16 } as const;

export interface Settings {
  readonly text: string;
  readonly lettering: Lettering;
  /** Dark columns between two repeats, at least. */
  readonly gap: number;
  readonly tapeColumns: number;
  readonly galaxies: boolean;
  readonly speed: Speed;
  readonly crop: Crop;
  readonly cellsPerDot: number;
  readonly scale: number;
  readonly palette: Palette;
  /** Pixels edited by hand. Replaces the lettering when set. */
  readonly drawing: Bitmap | null;
}

const DEFAULT_BACKGROUND = '#ffffff';
/** How a link says that there is no background. */
const NO_PAPER = 'none';
/** How a link asks for the banner without the editor. */
const BANNER_VIEW = ['view', 'banner'] as const;

export const DEFAULTS: Settings = {
  text: 'Hello Life',
  lettering: 'tall',
  gap: 8,
  tapeColumns: 90,
  galaxies: true,
  speed: 'normal',
  crop: 'trimmed',
  cellsPerDot: 8,
  scale: 2,
  palette: { cells: '#333333', background: DEFAULT_BACKGROUND },
  drawing: null,
};

/**
 * What a first visit starts with instead. Not part of the defaults, as links leave those out: other
 * defaults would recolour every banner that was ever shared.
 */
const START: Partial<Settings> = { palette: PHOSPHOR };
/** Where a narrow screen starts: the tape alone, short enough to read the letters. */
const NARROW_START: Partial<Settings> = { crop: 'tape', tapeColumns: 45 };

/** Settings for a new visit. A link, even to the defaults, looks the same on every screen. */
export function startSettings(fragment: string, narrow: boolean): Settings {
  if (fragment.replace(/^#/, '') !== '') return decodeSettings(fragment);
  return { ...DEFAULTS, ...START, ...(narrow ? NARROW_START : {}) };
}

/**
 * Settings as a URL fragment: the text, and whatever else differs from the defaults. The text is
 * always there to tell a link to the default banner from a first visit.
 */
export function encodeSettings(settings: Settings): string {
  const params = new URLSearchParams({ text: settings.text });
  const put = (key: string, value: string | number, fallback: string | number): void => {
    if (value !== fallback) params.set(key, String(value));
  };
  put('type', settings.lettering, DEFAULTS.lettering);
  put('gap', settings.gap, DEFAULTS.gap);
  put('tape', settings.tapeColumns, DEFAULTS.tapeColumns);
  put('galaxies', settings.galaxies ? 1 : 0, 1);
  put('speed', settings.speed, DEFAULTS.speed);
  put('crop', settings.crop, DEFAULTS.crop);
  put('zoom', settings.cellsPerDot, DEFAULTS.cellsPerDot);
  put('scale', settings.scale, DEFAULTS.scale);
  put('cells', settings.palette.cells.slice(1), DEFAULTS.palette.cells.slice(1));
  put('paper', paperName(settings.palette.background), paperName(DEFAULTS.palette.background));
  if (settings.drawing) params.set('pixels', encodeBitmap(settings.drawing));
  return params.toString();
}

/** A fragment that opens the banner without the editor. The editor's own links never do. */
export function encodeBannerView(settings: Settings): string {
  return `${encodeSettings(settings)}&${BANNER_VIEW.join('=')}`;
}

export function isBannerView(fragment: string): boolean {
  const [key, value] = BANNER_VIEW;
  return new URLSearchParams(fragment.replace(/^#/, '')).get(key) === value;
}

/** Read a URL fragment. Anything missing or malformed falls back to its default. */
export function decodeSettings(fragment: string): Settings {
  const params = new URLSearchParams(fragment.replace(/^#/, ''));
  return {
    text: (params.get('text') ?? DEFAULTS.text).slice(0, MAX_TEXT),
    lettering: oneOf(LETTERINGS, params.get('type'), DEFAULTS.lettering),
    gap: integer(params.get('gap'), GAP, DEFAULTS.gap),
    tapeColumns: integer(params.get('tape'), TAPE, DEFAULTS.tapeColumns),
    galaxies: params.get('galaxies') !== '0',
    speed: oneOf(SPEEDS, params.get('speed'), DEFAULTS.speed),
    crop: oneOf(CROPS, params.get('crop'), DEFAULTS.crop),
    cellsPerDot: oneOf(ZOOMS, toNumber(params.get('zoom')), DEFAULTS.cellsPerDot),
    scale: oneOf(SCALES, toNumber(params.get('scale')), DEFAULTS.scale),
    palette: {
      cells: color(params.get('cells'), DEFAULTS.palette.cells),
      background:
        params.get('paper') === NO_PAPER ? null : color(params.get('paper'), DEFAULT_BACKGROUND),
    },
    drawing: decodeBitmap(params.get('pixels')),
  };
}

/** `<columns>.<row>.<row>...`, each row in base 36 behind a leading 1 bit. */
function encodeBitmap(bitmap: Bitmap): string {
  const rows = Array.from({ length: bitmap.rows }, (_, y) => {
    let bits = '';
    for (let x = 0; x < bitmap.columns; x++) bits += getPixel(bitmap, x, y) ? '1' : '0';
    return BigInt(`0b1${bits}`).toString(36);
  });
  return `${String(bitmap.columns)}.${rows.join('.')}`;
}

function decodeBitmap(value: string | null): Bitmap | null {
  if (value === null || !/^\d{1,3}(\.[0-9a-z]+)+$/.test(value)) return null;
  const [width = '', ...rows] = value.split('.');
  const columns = Number(width);
  if (columns < 1 || columns > MAX_DRAWING.columns || rows.length > MAX_DRAWING.rows) return null;
  if (rows.some((row) => row.length > MAX_DRAWING.columns)) return null;
  const lines = rows.map((row) => {
    let bits = 0n;
    for (const digit of row) bits = bits * 36n + BigInt(Number.parseInt(digit, 36));
    return bits.toString(2).slice(1).replaceAll('1', '#');
  });
  if (lines.some((line) => line.length !== columns)) return null;
  return lines.length === 0 ? createBitmap(columns, 1) : bitmapFromRows(lines);
}

function oneOf<T>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

function toNumber(value: string | null): number | null {
  return value === null ? null : Number(value);
}

function integer(
  value: string | null,
  range: { readonly min: number; readonly max: number },
  fallback: number,
): number {
  if (value === null || !/^\d+$/.test(value)) return fallback;
  return Math.min(range.max, Math.max(range.min, Number(value)));
}

function paperName(background: string | null): string {
  return background?.slice(1) ?? NO_PAPER;
}

function color(value: string | null, fallback: string): string {
  const hex = `#${value ?? ''}`;
  return isHexColor(hex) ? hex.toLowerCase() : fallback;
}
