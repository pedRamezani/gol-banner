import { getPixel, type Bitmap } from '../ticker/bitmap';

const SVG = 'http://www.w3.org/2000/svg';

/** A small, decorative picture of a bitmap, in the text colour of where it is put. */
export function pixelPicture(bitmap: Bitmap): SVGElement {
  const { columns, rows } = bitmap;
  const squares: string[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      if (getPixel(bitmap, x, y)) squares.push(`M${String(x)} ${String(y)}h.85v.85h-.85z`);
    }
  }
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', squares.join(''));
  path.setAttribute('fill', 'currentColor');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${String(columns)} ${String(rows)}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(path);
  return svg;
}
