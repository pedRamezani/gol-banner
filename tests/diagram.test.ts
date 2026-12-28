import { expect, it } from 'vitest';
import { COLUMN_CELLS, PERIOD } from '../src/ticker/machine';
import { COPIER, LAUNCHER, partAt, pictured } from '../src/ui/diagram';

const COLUMNS = 21;
/** The only lit pixel here starts as the glider that reaches the copier first. */
const ONE = '#'.padStart(6, '.').padEnd(COLUMNS, '.');

/** Where the machine with one lit pixel differs from an idle one: the shapes that fly. */
function flying(generation: number): { x: number; y: number }[] {
  const { field, origin } = pictured(ONE);
  const idle = pictured('.'.repeat(COLUMNS)).field;
  field.step(generation);
  idle.step(generation);
  const still = new Set(idle.cells());
  return Array.from(field.cells())
    .filter((cell) => !still.has(cell))
    .map((cell) => ({
      x: (cell % field.width) - origin.x,
      y: Math.floor(cell / field.width) - origin.y,
    }));
}

it('labels the parts that do what the text says', () => {
  // One glider of five cells comes down the loop.
  const arriving = flying(0);
  expect(arriving).toHaveLength(5);
  expect(arriving.every(({ x }) => x < COPIER.x + COPIER.width)).toBe(true);

  // Two gliders leave the copier: one up the loop, the other towards the launcher.
  const copied = flying(3 * PERIOD);
  expect(copied).toHaveLength(10);
  expect(copied.every(({ x }) => x >= COPIER.x + COPIER.width && x < LAUNCHER.x)).toBe(true);
  const later = flying(4 * PERIOD);
  const top = (cells: { y: number }[]): number => Math.min(...cells.map(({ y }) => y));
  const bottom = (cells: { y: number }[]): number => Math.max(...cells.map(({ y }) => y));
  expect(top(later)).toBeLessThan(top(copied));
  expect(bottom(later)).toBeGreaterThan(bottom(copied));

  // The launcher sends off a spaceship on the tape, while the other glider is far up.
  const ship = flying(6 * PERIOD).filter(({ y }) => Math.abs(y) < 5);
  expect(ship.length).toBeGreaterThanOrEqual(9);
  expect(ship.every(({ x }) => x < LAUNCHER.x)).toBe(true);
  const next = flying(7 * PERIOD).filter(({ y }) => Math.abs(y) < 5);
  expect(Math.min(...ship.map(({ x }) => x)) - Math.min(...next.map(({ x }) => x))).toBe(
    COLUMN_CELLS,
  );

  // The eater leaves nothing of it, and is whole again: only the glider in the loop is left.
  expect(flying(12 * PERIOD)).toHaveLength(5);

  // The highlighted parts are the same ones.
  expect(new Set(ship.map(({ x, y }) => partAt(x, y)))).toEqual(new Set(['spaceships']));
  expect(new Set(later.map(({ x, y }) => partAt(x, y)))).toContain('loop');
});
