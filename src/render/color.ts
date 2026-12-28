export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface Palette {
  /** `#rrggbb` */
  readonly cells: string;
  /** `#rrggbb`, or null for none: a transparent picture. */
  readonly background: string | null;
}

/** What WCAG 2 asks of graphics (success criterion 1.4.11). */
const MIN_CONTRAST = 3;
const HEX = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: string): boolean {
  return HEX.test(value);
}

export function parseHexColor(value: string): Rgb {
  if (!isHexColor(value)) throw new RangeError(`Not a #rrggbb colour: ${value}`);
  const bits = Number.parseInt(value.slice(1), 16);
  return { r: bits >> 16, g: (bits >> 8) & 255, b: bits & 255 };
}

/** WCAG contrast ratio, from 1 for equal lightness to 21 for black on white. */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function luminance(color: string): number {
  const linear = (channel: number): number => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const { r, g, b } = parseHexColor(color);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** What to put behind the cells where nothing can be transparent: white, unless they are light. */
export function backdrop(cells: string): string {
  return contrastRatio(cells, '#ffffff') >= MIN_CONTRAST ? '#ffffff' : '#000000';
}

/**
 * Why a banner in these colours is blank or hard to see, or nothing if it is fine. Without a
 * background that depends on the page the banner ends up on.
 */
export function describeContrast({ cells, background }: Palette): string {
  if (background === null) return '';
  if (cells === background) {
    return 'Cells and background are the same colour, so the banner looks blank.';
  }
  if (contrastRatio(cells, background) >= MIN_CONTRAST) return '';
  return 'These colours have little contrast, so the banner is hard to see.';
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
