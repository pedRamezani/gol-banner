import { loopLengthFor } from './build';
import { COLUMN_QUANTUM, PERIOD } from './machine';

export const SPEEDS = ['slow', 'normal', 'fast'] as const;
export type Speed = (typeof SPEEDS)[number];

/** Generations we would like between two frames. */
const TARGET_STEP: Readonly<Record<Speed, number>> = { slow: 12, normal: 24, fast: 46 };

export interface LoopPlan {
  readonly columns: number;
  /** Generations per frame. Divides the loop exactly, so the last frame meets the first. */
  readonly step: number;
  readonly frames: number;
}

/**
 * Choose a loop length and a frame step for a message.
 *
 * The step has to divide the loop. When it also shares a factor with the period of
 * the guns, those are caught in the same few poses in every frame and look frozen,
 * so up to two extra column steps are spent on finding a better pair.
 */
export function planLoop(minimumColumns: number, speed: Speed): LoopPlan {
  const target = TARGET_STEP[speed];
  const shortest = loopLengthFor(minimumColumns);
  let best: LoopPlan | undefined;
  let bestCost = Infinity;
  for (let extra = 0; extra <= 2; extra++) {
    const columns = shortest + extra * COLUMN_QUANTUM;
    const loop = columns * PERIOD;
    for (let step = 6; step <= 92; step++) {
      if (loop % step !== 0) continue;
      const poses = PERIOD / gcd(step, PERIOD);
      const cost = Math.abs(Math.log(step / target)) + (poses <= 2 ? 1 : 0) + extra * 0.06;
      if (cost < bestCost) {
        bestCost = cost;
        best = { columns, step, frames: loop / step };
      }
    }
  }
  if (best === undefined) throw new Error('Every loop is divisible by the period');
  return best;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}
