import { bitmapFromRows } from '../ticker/bitmap';
import { buildTicker, MACHINE_COLUMNS } from '../ticker/build';
import { COLUMN_CELLS, ROW_CELLS } from '../ticker/machine';

/**
 * The labelled picture of the machine. It is drawn from the real pattern: one row with
 * the shortest loop and a tape that is just long enough to show the ships.
 */
const MESSAGE = '##.######.####.#####.';
const TAPE_COLUMNS = 5;
/** A moment when no two shapes overlap. */
const GENERATION = 36;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Boxes and points are in cells from where the ships appear, like those in `machine.ts`. */
const VIEW: Box = { x: -123, y: -174, width: 206, height: 194 };
/** Turns an arriving glider into two, and sends one of them back up the loop. */
export const COPIER: Box = { x: -76, y: -82, width: 43, height: 79 };
/** Turns the other glider into a spaceship. */
export const LAUNCHER: Box = { x: 3, y: -26, width: 18, height: 37 };

interface Label {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  /** The side of the text that sits on `x`. */
  readonly side: 'left' | 'middle' | 'right';
}

const LABELS: readonly Label[] = [
  { text: 'Loop', x: 0, y: -92, side: 'middle' },
  { text: 'Copier', x: COPIER.x - 4, y: -42, side: 'right' },
  { text: 'Launcher', x: LAUNCHER.x + LAUNCHER.width + 4, y: -8, side: 'left' },
  { text: 'Spaceships', x: -66, y: 14, side: 'left' },
  { text: 'Eater', x: VIEW.x + 2, y: 14, side: 'left' },
];

/** Which way things fly: up and down the loop, and along the tape. */
const ARROWS = 'M30-72 48-90m-7 0h7v7 M-16-124-34-106m0-7v7h7 M-70 14h-18m5-5-5 5 5 5';

/** The one-row ticker behind the picture, and the field position its coordinates start from. */
export function pictured(message = MESSAGE): {
  field: ReturnType<typeof buildTicker>['field'];
  origin: { x: number; y: number };
} {
  const bitmap = bitmapFromRows([message]);
  const { field, tape } = buildTicker({ bitmap, tapeColumns: TAPE_COLUMNS, galaxies: false });
  const x = tape.right + MACHINE_COLUMNS * COLUMN_CELLS;
  return { field, origin: { x, y: tape.top + ROW_CELLS / 2 } };
}

/** Fill the empty box on the page with the picture and its labels. */
export function drawDiagram(container: HTMLElement): void {
  const { field, origin } = pictured();
  field.step(GENERATION);
  const cells = Array.from(field.cells(), (cell) => {
    const x = (cell % field.width) - origin.x;
    const y = Math.floor(cell / field.width) - origin.y;
    return `M${String(x)} ${String(y)}h1v1h-1z`;
  });

  const svg = createSvg('svg', { viewBox: Object.values(boxOf(VIEW)).join(' ') });
  svg.append(
    createSvg('rect', { class: 'part', ...boxOf(COPIER) }),
    createSvg('rect', { class: 'part', ...boxOf(LAUNCHER) }),
    createSvg('path', { class: 'arrows', d: ARROWS }),
    createSvg('path', { class: 'cells', d: cells.join('') }),
  );
  const labels = LABELS.map(({ text, x, y, side }) => {
    const label = document.createElement('span');
    label.textContent = text;
    label.className = side;
    label.style.left = `${String(((x - VIEW.x) / VIEW.width) * 100)}%`;
    label.style.top = `${String(((y - VIEW.y) / VIEW.height) * 100)}%`;
    return label;
  });
  container.replaceChildren(svg, ...labels);
}

function boxOf({ x, y, width, height }: Box): Record<'x' | 'y' | 'width' | 'height', string> {
  return { x: String(x), y: String(y), width: String(width), height: String(height) };
}

function createSvg(name: string, attributes: Readonly<Record<string, string>>): SVGElement {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}
