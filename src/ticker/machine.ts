/**
 * One row of the ticker, taken apart.
 *
 * Derived from golly-ticker.rle, which ships with Golly: GollyTicker-Take4 by
 * Brice Due (2005), modified by Dave Greene (2006), with memory loops from Alan
 * Hensel's Decimal Counter (1994).
 *
 * Coordinates are relative to the point where a row's spaceships appear: x = 0 is
 * the first ship, y = 0 is the middle of the ship lane. Everything is given at a
 * generation that is a multiple of `PERIOD`.
 *
 * Gliders circulate in a loop between BASE and HEAD, one slot per text column.
 * A glider in a slot is a lit pixel. On each turn CROSSING copies it: one copy
 * goes round again, the other becomes a lightweight spaceship on the tape.
 */
import { decodeRle, type Cell } from '../life/rle';

/** Generations between two neighbouring slots, so also between two columns. */
export const PERIOD = 46;
/** Cells between two columns on the tape: a spaceship travels at c/2. */
export const COLUMN_CELLS = PERIOD / 2;
/** Cells between two text rows. */
export const ROW_CELLS = 18;
/** Each row sits this many columns to the right of the row outside it. */
export const ROW_SHIFT_COLUMNS = 5;
/** Loop length of the original machine. */
export const ORIGINAL_COLUMNS = 41;
/** HEAD can move along the diagonal only in steps that add this many columns. */
export const COLUMN_QUANTUM = 4;
/** Shorter loops than this fold HEAD into BASE. */
export const MIN_COLUMNS = 21;

export type Glyph = readonly Cell[];

const glyph = (x: number, y: number, rle: string): Glyph =>
  decodeRle(rle).map((cell) => ({ x: cell.x + x, y: cell.y + y }));

export const BASE = glyph(
  -73,
  -79,
  '7b2o$7b2o13$3o3b3o$o2bobo2bo$2obobob2o$2o5b2o5$2b2ob2o$o2bobo2bo$obo3bo3bo3b3o$3o3bo3bo3bobo$8bo2bobo2bo$10b2ob2o5$8b2o5b2o$8b2obobob2o$8bo2bobo2bo$8b3o3b3o10$27b2o5bo$27b2o2$15b2o$15b2o8$86b2o$86b2o3$27bo7bo44bo5bo$26b4o3b4o42b3o3b3o$26bo3bobo3bo42bob2ob2obo$27bo2bobo2bo42b2o7b2o$27b3o3b3o42b2o7b2o$78b3o5b3o$80b3ob3o$82bobo$79bo2bobo2bo$78bo2bo3bo2bo$79b2o5b2o$34b2o$34b2o11$86b2o$86b2o!',
);

/** The part of the copier that is disturbed while a glider passes through it. */
export const CROSSING = glyph(-41, -35, '2bo$bobo$o3bo$2ob2o$2ob2o2$2ob2o$2ob2o$o3bo$b3o$2bo!');

export const HEAD = glyph(
  151,
  -283,
  'b4o7b2o$o3bo6bo2bo12b2o$o10bo2b2o11b2o$bob2obo4bo2bo$4b3o6bo2$4b3o6bo$3b2obo4bo2bo$2bo8bo2b2o$3b2o6bo2bo$4bo7b2o3$37b2o$37b2o5$31bo5bo$30b3o3b3o$29bo2b2ob2o2bo$29bo3bobo3bo$31bobobobo2$28b2ob2o3b2ob2o$30bo7bo5$37bo$36b3o$35bo3bo$34bo5bo$34bo5bo$35bo3bo2$35bo3bo$34bo5bo$30b2o2bo5bo$30b2o3bo3bo$36b3o$37bo!',
);

/** Slots on the way up to HEAD. Two glider phases alternate, 23 cells per pair. */
export const RISING: readonly [Glyph, Glyph] = [
  glyph(-28, -48, 'bo$b2o$obo!'),
  glyph(-16, -59, '2o$b2o$o!'),
];
export const RISING_SLOTS = 18;

/** The two slots inside HEAD, where the glider is turned around. */
export const TURNING: readonly [Glyph, Glyph] = [
  glyph(176, -255, 'b2o$2o$2bo!'),
  glyph(165, -267, 'bo$2o$obo!'),
];

/** Slots on the way back down to BASE. */
export const FALLING: readonly [Glyph, Glyph] = [
  glyph(152, -266, 'bo$o$3o!'),
  glyph(141, -254, 'o$obo$2o!'),
];
export const FALLING_SLOTS = 19;

/** The two slots inside the copier. The second one replaces CROSSING. */
export const SPLIT = glyph(-50, -47, '5bo$6b2o$5b2o$2bo$obo$b2o!');
export const MERGE = glyph(-39, -36, '2o$b2o2bobo$6b2o$6bo!');

/** The outgoing copy, for the two periods before it becomes a spaceship. */
export const OUTGOING: readonly [Glyph, Glyph] = [
  glyph(-22, -24, 'o$b2o$2o!'),
  glyph(-11, -12, 'obo$b2o$bo!'),
];

/** Spaceship phases on even and odd columns; each is relative to its own column. */
export const SHIP: readonly [Glyph, Glyph] = [
  glyph(0, -1, '4o$o3bo$o$bo2bo!'),
  glyph(0, -2, 'bo2bo$o$o3bo$4o!'),
];

/**
 * The eaters that end the tape. A ship is absorbed only when the eater sits at
 * the right parity: FISHHOOK[0] at odd distances from a row's origin, FISHHOOK[1]
 * at even ones. Found by exhaustive search; the original alternates them too.
 */
export const FISHHOOK: readonly [Glyph, Glyph] = [
  glyph(0, 2, '2b2o$bobo$bo$2o!'),
  glyph(0, -5, '2o$bo$bobo$2b2o!'),
];

/** Kok's galaxy (Jan Kok, 1971), centred: period 8, never wider than 13 cells. */
export const GALAXY = glyph(-4, -4, '6ob2o$6ob2o$7b2o$2o5b2o$2o5b2o$2o5b2o$2o$2ob6o$2ob6o!');
export const GALAXY_PERIOD = 8;
