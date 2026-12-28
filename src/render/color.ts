export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface Palette {
  /** `#rrggbb` */
  readonly cells: string;
  readonly background: string;
}

const HEX = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: string): boolean {
  return HEX.test(value);
}

export function parseHexColor(value: string): Rgb {
  if (!isHexColor(value)) throw new RangeError(`Not a #rrggbb colour: ${value}`);
  const bits = Number.parseInt(value.slice(1), 16);
  return { r: bits >> 16, g: (bits >> 8) & 255, b: bits & 255 };
}

/** Hue in degrees, saturation and value from 0 to 1. */
export interface Hsv {
  readonly h: number;
  readonly s: number;
  readonly v: number;
}

export function rgbToHsv({ r, g, b }: Rgb): Hsv {
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  let h = 0;
  if (range > 0) {
    if (max === r) h = ((g - b) / range + 6) % 6;
    else if (max === g) h = (b - r) / range + 2;
    else h = (r - g) / range + 4;
  }
  return { h: h * 60, s: max === 0 ? 0 : range / max, v: max / 255 };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const channel = (offset: number): string => {
    const k = (offset + h / 60) % 6;
    const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

/** Whether typing on could still make this a hex value: `d8` can, `zz` cannot. */
export function isHexStart(value: string): boolean {
  return /^#?[0-9a-f]{0,6}$/i.test(value.trim());
}

/** Accept what people type: with or without `#`, three digits or six. */
export function normalizeHex(value: string): string | null {
  const digits = value.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(digits)) return `#${digits.replace(/./g, '$&$&')}`;
  return /^[0-9a-f]{6}$/.test(digits) ? `#${digits}` : null;
}
