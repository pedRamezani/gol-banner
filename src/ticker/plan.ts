import { loopLengthFor } from './build';
import { COLUMN_QUANTUM, PERIOD } from './machine';

export const SPEEDS = ['slow', 'normal', 'fast'] as const;
export type Speed = (typeof SPEEDS)[number];

/** Generations we would like to play per hundredth of a second. */
const TARGET_RATE: Readonly<Record<Speed, number>> = { slow: 3, normal: 6, fast: 11.5 };
/**
 * Hundredths of a second a frame may last. Many browsers slow GIF frames below 2
 * down to 10, and frames above 8 look like a slide show.
 */
const DELAY = { min: 2, ideal: 4, max: 8 };
/** Generations between two frames. Beyond two columns the ships are hard to follow. */
const STEP = { min: 4, max: 2 * PERIOD };
/** Column steps a loop may grow by to find even speeds. */
const MAX_EXTRA = 4;

export interface Pace {
  /** Generations per frame. Divides the loop exactly, so the last frame meets the first. */
  readonly step: number;
  /** Hundredths of a second per frame, on screen and in the GIF. */
  readonly delay: number;
}

export interface LoopPlan extends Pace {
  readonly columns: number;
  readonly frames: number;
}

/** Plan the loop for a message and how to play it. Only the playback depends on the speed. */
export function planLoop(minimumColumns: number, speed: Speed): LoopPlan {
  const columns = chooseColumns(minimumColumns);
  const { step, delay } = choosePace(columns, speed);
  return { columns, step, delay, frames: (columns * PERIOD) / step };
}

/**
 * The spacings in a range that give different loops, in ascending order.
 *
 * Loops grow several columns at a time, so neighbouring spacings often share one.
 * Each loop is listed once, under the widest spacing that leads to it.
 */
export function usefulGaps(
  ink: number,
  range: { readonly min: number; readonly max: number },
): number[] {
  const gaps: number[] = [];
  for (let gap = range.min; gap <= range.max; gap++) {
    if (gap === range.max || chooseColumns(ink + gap) !== chooseColumns(ink + gap + 1)) {
      gaps.push(gap);
    }
  }
  return gaps;
}

/**
 * Choose a loop length that plays well at every speed.
 *
 * Some lengths have so few divisors that no step comes near the target rate, so a
 * few extra column steps may be spent on finding a better one.
 */
function chooseColumns(minimumColumns: number): number {
  const shortest = loopLengthFor(minimumColumns);
  let best = shortest;
  let bestCost = Infinity;
  for (let extra = 0; extra <= MAX_EXTRA; extra++) {
    const columns = shortest + extra * COLUMN_QUANTUM;
    const worst = Math.max(...SPEEDS.map((speed) => choosePace(columns, speed).cost));
    const cost = worst + extra * 0.06;
    if (cost < bestCost) {
      bestCost = cost;
      best = columns;
    }
  }
  return best;
}

/**
 * Choose the frame step and delay that come closest to the target rate.
 *
 * The step has to divide the loop. When it is a multiple of half the period of the
 * guns, those are caught in the same one or two poses in every frame and look
 * frozen, so such steps are never used.
 */
function choosePace(columns: number, speed: Speed): Pace & { readonly cost: number } {
  const loop = columns * PERIOD;
  let best: Pace | undefined;
  let bestCost = Infinity;
  for (let step = STEP.min; step <= STEP.max; step++) {
    if (loop % step !== 0 || step % (PERIOD / 2) === 0) continue;
    for (let delay = DELAY.min; delay <= DELAY.max; delay++) {
      const unevenness = Math.abs(Math.log(step / delay / TARGET_RATE[speed]));
      const cost = unevenness + 0.05 * Math.abs(Math.log(delay / DELAY.ideal));
      if (cost < bestCost) {
        bestCost = cost;
        best = { step, delay };
      }
    }
  }
  // Prime lengths beyond the longest step have nothing to offer.
  return { ...(best ?? { step: 2, delay: DELAY.min }), cost: bestCost };
}
