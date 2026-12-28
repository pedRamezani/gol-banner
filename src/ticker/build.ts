import { Field } from '../life/field';
import { getPixel, type Bitmap } from './bitmap';
import {
  BASE,
  COLUMN_CELLS,
  COLUMN_QUANTUM,
  CROSSING,
  FALLING,
  FALLING_SLOTS,
  FISHHOOK,
  GALAXY,
  GALAXY_PERIOD,
  HEAD,
  MERGE,
  MIN_COLUMNS,
  ORIGINAL_COLUMNS,
  OUTGOING,
  RISING,
  RISING_SLOTS,
  ROW_CELLS,
  ROW_SHIFT_COLUMNS,
  SHIP,
  SPLIT,
  TURNING,
  type Glyph,
} from './machine';

export interface TickerOptions {
  /** One full turn of the message. Its width must satisfy `isLoopLength`. */
  readonly bitmap: Bitmap;
  /** Columns of tape visible to the left of the machine. */
  readonly tapeColumns: number;
  /** Line the end of the tape with Kok's galaxies, as Golly's banner does. */
  readonly galaxies: boolean;
}

export interface Ticker {
  readonly field: Field;
  /** Generations until the tape reads the same again. */
  readonly loopGenerations: number;
  /** The part of the field that only ships cross: rows from `top` up to `bottom`, columns up to `right`. */
  readonly tape: { readonly top: number; readonly bottom: number; readonly right: number };
}

const MARGIN = 24;
/** Text columns the machine and its gliders reach left of the first ship on the outer rows. */
export const MACHINE_COLUMNS = 3;
/** Centres of the two galaxy columns, left of the eaters. */
const GALAXY_OFFSETS = [-10, -29] as const;

/** Loop lengths the machine can be built for: 21, 25, 29, ... 41, ... */
export function isLoopLength(columns: number): boolean {
  return columns >= MIN_COLUMNS && (columns - ORIGINAL_COLUMNS) % COLUMN_QUANTUM === 0;
}

/** Smallest buildable loop with room for `columns`. */
export function loopLengthFor(columns: number): number {
  const steps = Math.ceil((Math.max(columns, MIN_COLUMNS) - MIN_COLUMNS) / COLUMN_QUANTUM);
  return MIN_COLUMNS + steps * COLUMN_QUANTUM;
}

/** Place every part of the machine, with the tape already full, at generation 0. */
export function buildTicker(options: TickerOptions): Ticker {
  const { bitmap, tapeColumns, galaxies } = options;
  const { columns, rows } = bitmap;
  if (!isLoopLength(columns)) {
    throw new RangeError(`No loop holds exactly ${String(columns)} columns`);
  }

  const cells: number[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  /** HEAD sits this many 23-cell steps further out than in the original. */
  const extension = (columns - ORIGINAL_COLUMNS) / COLUMN_QUANTUM;
  const reach = extension * COLUMN_CELLS;
  const rising = RISING_SLOTS + 2 * extension;
  const falling = FALLING_SLOTS + 2 * extension;
  const upperRows = Math.ceil(rows / 2);

  for (let row = 0; row < rows; row++) {
    const upper = row < upperRows;
    // A chevron: rows step to the right towards the middle, from both sides.
    const shift = (upper ? row : 2 * upperRows - row) * ROW_SHIFT_COLUMNS;
    const originX = shift * COLUMN_CELLS;
    const originY = row * ROW_CELLS;
    const flip = upper ? 1 : -1;

    const put = (glyph: Glyph, dx = 0, dy = 0): void => {
      for (const cell of glyph) {
        const x = originX + cell.x + dx;
        const y = originY + flip * (cell.y + dy);
        cells.push(x, y);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    };
    /** `age` counts periods since the outgoing copy was made; age 2 is the first ship. */
    const lit = (age: number): boolean => getPixel(bitmap, mod(shift + 2 - age, columns), row);

    put(BASE);
    put(HEAD, reach, -reach);

    let age = 0;
    for (let i = 0; i < rising; i++, age++) {
      const step = (i >> 1) * COLUMN_CELLS;
      if (lit(age)) put(RISING[i % 2 === 0 ? 0 : 1], step, -step);
    }
    for (const glyph of TURNING) if (lit(age++)) put(glyph, reach, -reach);
    for (let i = 0; i < falling; i++, age++) {
      const step = reach - (i >> 1) * COLUMN_CELLS;
      if (lit(age)) put(FALLING[i % 2 === 0 ? 0 : 1], step, -step);
    }
    if (lit(age++)) put(SPLIT);
    put(lit(age) ? MERGE : CROSSING);

    OUTGOING.forEach((glyph, i) => {
      if (lit(i)) put(glyph);
    });
    const shipColumns = shift + tapeColumns;
    for (let i = 0; i < shipColumns; i++) {
      if (lit(i + 2)) put(SHIP[i % 2 === 0 ? 0 : 1], -i * COLUMN_CELLS);
    }

    // Same field column on every row, two cells left of the last text column.
    const endX = -shipColumns * COLUMN_CELLS - 2;
    put(FISHHOOK[mod(endX, 2) === 1 ? 0 : 1], endX);
    if (galaxies) {
      GALAXY_OFFSETS.forEach((offset, i) => {
        put(galaxyPhase(row * 3 + i * 5), endX + offset);
      });
    }
  }

  const left = minX - MARGIN;
  const top = minY - MARGIN;
  const field = new Field(maxX - left + MARGIN + 1, maxY - top + MARGIN + 1);
  for (let i = 0; i < cells.length; i += 2) {
    field.set((cells[i] as number) - left, (cells[i + 1] as number) - top);
  }
  return {
    field,
    loopGenerations: columns * COLUMN_CELLS * 2,
    tape: {
      top: -ROW_CELLS / 2 - top,
      bottom: (rows - 1) * ROW_CELLS + ROW_CELLS / 2 - top,
      right: -left - MACHINE_COLUMNS * COLUMN_CELLS,
    },
  };
}

function mod(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

/** The galaxy after `phase` generations. */
function galaxyPhase(phase: number): Glyph {
  const size = 21;
  const centre = (size - 1) / 2;
  const field = new Field(size, size);
  for (const cell of GALAXY) field.set(cell.x + centre, cell.y + centre);
  field.step(phase % GALAXY_PERIOD);
  return Array.from(field.cells(), (index) => ({
    x: (index % size) - centre,
    y: Math.floor(index / size) - centre,
  }));
}
