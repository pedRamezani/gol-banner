export const CROPS = ['machine', 'trimmed', 'tape'] as const;
export type Crop = (typeof CROPS)[number];

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What a view needs to know about the field the cells came from. */
export interface FieldInfo {
  readonly width: number;
  readonly height: number;
  readonly tape: { readonly top: number; readonly bottom: number; readonly right: number };
}

/** One byte per dot: 1 where any cell under the dot is alive. */
export interface Raster {
  readonly width: number;
  readonly height: number;
  readonly dots: Uint8Array;
}

/** Cells kept above and below the tape in the trimmed crop: the framing of Golly's banner. */
const TRIM = 280;
const TAPE_PADDING = 24;

export function cropRect(field: FieldInfo, crop: Crop): Rect {
  const { tape } = field;
  const padding = crop === 'trimmed' ? TRIM : TAPE_PADDING;
  const top = crop === 'machine' ? 0 : Math.max(0, tape.top - padding);
  const bottom = crop === 'machine' ? field.height : Math.min(field.height, tape.bottom + padding);
  const width = crop === 'tape' ? tape.right : field.width;
  return { x: 0, y: top, width, height: bottom - top };
}

/** The size of an exported picture, in pixels. */
export function pictureSize(
  field: FieldInfo,
  view: { readonly crop: Crop; readonly cellsPerDot: number; readonly scale: number },
): { width: number; height: number } {
  const rect = cropRect(field, view.crop);
  return {
    width: Math.ceil(rect.width / view.cellsPerDot) * view.scale,
    height: Math.ceil(rect.height / view.cellsPerDot) * view.scale,
  };
}

/** Zoom out the way Golly does: a dot is drawn if anything under it is alive. */
export function rasterize(
  cells: Uint32Array,
  fieldWidth: number,
  rect: Rect,
  cellsPerDot: number,
): Raster {
  const width = Math.ceil(rect.width / cellsPerDot);
  const height = Math.ceil(rect.height / cellsPerDot);
  const dots = new Uint8Array(width * height);
  for (const cell of cells) {
    const y = Math.floor(cell / fieldWidth) - rect.y;
    const x = (cell % fieldWidth) - rect.x;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) continue;
    dots[Math.floor(y / cellsPerDot) * width + Math.floor(x / cellsPerDot)] = 1;
  }
  return { width, height, dots };
}

/** Repeat every dot `scale` times in both directions. */
export function enlarge(raster: Raster, scale: number): Raster {
  if (scale === 1) return raster;
  const width = raster.width * scale;
  const height = raster.height * scale;
  const dots = new Uint8Array(width * height);
  for (let y = 0; y < raster.height; y++) {
    const start = y * scale * width;
    for (let x = 0; x < raster.width; x++) {
      if (raster.dots[y * raster.width + x] === 1) {
        dots.fill(1, start + x * scale, start + (x + 1) * scale);
      }
    }
    for (let i = 1; i < scale; i++) dots.copyWithin(start + i * width, start, start + width);
  }
  return { width, height, dots };
}
