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

/** The parts of the machine that the text explains. */
const PARTS = ['loop', 'copier', 'launcher', 'spaceships', 'eater'] as const;
export type Part = (typeof PARTS)[number];

export function isPart(name: string | undefined): name is Part {
  return PARTS.some((part) => part === name);
}

/** Between the last spaceship and the eater, and the height of the tape around its middle. */
const TAPE = { end: -104, reach: 10 };

/** The part that a cell belongs to. What is in no other part guides the loop. */
export function partAt(x: number, y: number): Part {
  const isIn = (box: Box): boolean =>
    x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
  if (isIn(COPIER)) return 'copier';
  if (isIn(LAUNCHER)) return 'launcher';
  if (Math.abs(y) > TAPE.reach || x >= LAUNCHER.x) return 'loop';
  return x < TAPE.end ? 'eater' : 'spaceships';
}

interface Label {
  readonly part: Part;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  /** The side of the text that sits on `x`. */
  readonly side: 'left' | 'middle' | 'right';
}

const LABELS: readonly Label[] = [
  { part: 'loop', text: 'Loop', x: 0, y: -92, side: 'middle' },
  { part: 'copier', text: 'Copier', x: COPIER.x - 4, y: -42, side: 'right' },
  { part: 'launcher', text: 'Launcher', x: LAUNCHER.x + LAUNCHER.width + 4, y: -8, side: 'left' },
  { part: 'spaceships', text: 'Spaceships', x: -66, y: 14, side: 'left' },
  { part: 'eater', text: 'Eater', x: VIEW.x + 2, y: 14, side: 'left' },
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
  const cells: Record<Part, string> = {
    loop: '',
    copier: '',
    launcher: '',
    spaceships: '',
    eater: '',
  };
  for (const cell of field.cells()) {
    const x = (cell % field.width) - origin.x;
    const y = Math.floor(cell / field.width) - origin.y;
    cells[partAt(x, y)] += `M${String(x)} ${String(y)}h1v1h-1z`;
  }

  const svg = createSvg('svg', { viewBox: Object.values(boxOf(VIEW)).join(' ') });
  svg.append(
    createSvg('rect', { class: 'part', 'data-part': 'copier', ...boxOf(COPIER) }),
    createSvg('rect', { class: 'part', 'data-part': 'launcher', ...boxOf(LAUNCHER) }),
    createSvg('path', { class: 'arrows', d: ARROWS }),
    ...PARTS.map((part) =>
      createSvg('path', { class: 'cells', 'data-part': part, d: cells[part] }),
    ),
  );
  const labels = LABELS.map(({ part, text, x, y, side }) => {
    const label = document.createElement('span');
    label.textContent = text;
    label.className = side;
    label.dataset.part = part;
    label.style.left = `${String(((x - VIEW.x) / VIEW.width) * 100)}%`;
    label.style.top = `${String(((y - VIEW.y) / VIEW.height) * 100)}%`;
    return label;
  });
  container.replaceChildren(svg, ...labels);
}

/** Set one part of the picture off from the others. */
export function highlightPart(container: HTMLElement, part: Part): void {
  for (const element of container.querySelectorAll('[data-part]')) {
    element.classList.toggle('current', element.getAttribute('data-part') === part);
  }
}

function boxOf({ x, y, width, height }: Box): Record<'x' | 'y' | 'width' | 'height', string> {
  return { x: String(x), y: String(y), width: String(width), height: String(height) };
}

function createSvg(name: string, attributes: Readonly<Record<string, string>>): SVGElement {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}
