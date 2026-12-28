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
