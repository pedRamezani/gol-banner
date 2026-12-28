import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Field } from '../src/life/field';
import { resizeColumns } from '../src/ticker/bitmap';
import { buildTicker } from '../src/ticker/build';
import { setText } from '../src/ticker/font';
import type { LoopPlan } from '../src/ticker/plan';
import { loopOf, Player } from '../src/ui/player';
import { Replay } from '../src/ui/replay';

/** Two speeds on the same loop, and a longer loop. */
const plan: LoopPlan = { columns: 21, step: 14, delay: 4, frames: 69 };
const finer: LoopPlan = { columns: 21, step: 7, delay: 2, frames: 138 };
const longer: LoopPlan = { columns: 25, step: 10, delay: 2, frames: 115 };

describe('Player', () => {
  let tick: (now: number) => void;
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (callback: (now: number) => void) => {
      tick = callback;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function paused(at: number, available = plan.frames): Player {
    const player = new Player(false, () => undefined);
    player.setProgress(available, plan);
    player.seek(at);
    return player;
  }

  it('steps through single generations and round the ends of the loop', () => {
    const player = paused(0);
    player.stepBy(-1);
    expect(player.generation).toBe(loopOf(plan) - 1);
    player.stepBy(1);
    player.stepBy(1);
    expect(player.generation).toBe(1);
  });

  it('plays on from between two frames with the next frame', () => {
    const player = paused(20);
    player.playing = true;
    tick(1000);
    expect(player.generation).toBe(28);
    tick(2000);
    expect(player.generation).toBe(42);
  });

  it('plays from the last generations into the start of the loop', () => {
    const player = paused(loopOf(plan) - 3);
    player.playing = true;
    tick(1000);
    expect(player.generation).toBe(0);
  });

  it('waits for a frame that has not arrived', () => {
    const player = paused(500, 10);
    player.playing = true;
    tick(1000);
    expect(player.generation).toBe(500);
  });

  it('keeps the exact generation when only the frames change', () => {
    const player = paused(501);
    player.setProgress(1, finer);
    expect(player.generation).toBe(501);
  });

  it('keeps the share of a loop with another length, and finds the way back', () => {
    const player = paused(501);
    player.setProgress(1, longer);
    expect(player.generation).toBe(Math.round((501 / loopOf(plan)) * loopOf(longer)));
    player.setProgress(1, plan);
    expect(player.generation).toBe(501);
  });
});

describe('Replay', () => {
  it('finds the same cells as a simulation that never stopped, in any order', () => {
    const bitmap = resizeColumns(setText('Hi', 'tall'), plan.columns);
    const { field } = buildTicker({ bitmap, tapeColumns: 30, galaxies: true });
    const { width, height } = field;
    const every: Uint32Array[] = [];
    for (let generation = 0; generation < 3 * plan.step; generation++) {
      every.push(field.cells());
      field.step();
    }
    const frames = every.filter((_, generation) => generation % plan.step === 0);
    const run = { plan, field: { width, height }, frames };
    const replay = new Replay();
    for (const generation of [0, 1, 13, 5, 14, 15, 41, 16, 13, 12, 28]) {
      expect(replay.cellsAt(run, generation), String(generation)).toEqual(every[generation]);
    }
    expect(replay.cellsAt(run, 3 * plan.step)).toBeNull();
    expect(replay.cellsAt(run, 3 * plan.step + 1)).toBeNull();
  });

  it('starts again for another run', () => {
    const replay = new Replay();
    const line = (x: number): Uint32Array => Uint32Array.of(20 + x, 30 + x, 40 + x);
    const run = (x: number): Parameters<Replay['cellsAt']>[0] => ({
      plan: { step: 4 },
      field: { width: 10, height: 10 },
      frames: [line(x)],
    });
    expect([...(replay.cellsAt(run(3), 1) ?? [])]).toEqual([32, 33, 34]);
    expect([...(replay.cellsAt(run(5), 1) ?? [])]).toEqual([34, 35, 36]);
    expect(Field.from(line(3), 10, 10).cells()).toEqual(line(3));
  });
});
