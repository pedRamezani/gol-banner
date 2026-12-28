import type { LoopPlan } from '../ticker/plan';
import { PERIOD } from '../ticker/machine';

/** How far playback may fall behind before it stops trying to catch up. */
const MAX_LAG_MS = 100;

/**
 * Holds the position in a loop whose frames may still be arriving. Playing goes from
 * frame to frame; a paused position can be any generation.
 */
export class Player {
  playing: boolean;
  /** May lie between two frames, or ahead of the frames that have arrived. */
  generation = 0;
  readonly #onChange: () => void;
  #available = 0;
  #plan: LoopPlan | null = null;
  /**
   * The position last played or picked, on the loop it belonged to. Every new plan
   * is mapped from here, so rounding does not add up.
   */
  #anchor = { generation: 0, loop: 1 };
  #due = 0;

  constructor(playing: boolean, onChange: () => void) {
    this.playing = playing;
    this.#onChange = onChange;
    requestAnimationFrame(this.#tick);
  }

  /** Tell the player how much of a run has arrived. A new plan means a new run. */
  setProgress(available: number, plan: LoopPlan): void {
    this.#available = available;
    if (plan === this.#plan) return;
    this.#plan = plan;
    if (this.playing) {
      const frame = Math.floor(this.generation / plan.step);
      this.#moveTo(Math.min(frame, available - 1) * plan.step);
    } else {
      this.generation = this.#anchored(loopOf(plan));
    }
  }

  seek(generation: number): void {
    if (!this.#plan) return;
    this.#moveTo(Math.max(0, Math.min(generation, loopOf(this.#plan) - 1)));
    this.#onChange();
  }

  /** Move by single generations, across the ends of the loop. */
  stepBy(generations: number): void {
    if (!this.#plan) return;
    const loop = loopOf(this.#plan);
    this.seek((this.generation + generations + loop) % loop);
  }

  /** The same generation, or the same share of a loop with another length. */
  #anchored(next: number): number {
    const { generation, loop } = this.#anchor;
    return next === loop ? generation : Math.round((generation / loop) * next) % next;
  }

  #moveTo(generation: number): void {
    this.generation = generation;
    if (this.#plan) this.#anchor = { generation, loop: loopOf(this.#plan) };
  }

  readonly #tick = (now: number): void => {
    requestAnimationFrame(this.#tick);
    if (!this.playing || !this.#plan || now < this.#due) return;
    // Counting from when the frame was due keeps the average right on any screen.
    const from = now - this.#due > MAX_LAG_MS ? now : this.#due;
    const { step, delay, frames } = this.#plan;
    this.#due = from + delay * 10;
    // From between two frames, the next one is a shorter step away.
    const frame = Math.floor(this.generation / step);
    const next = (frame + 1) % frames;
    if (frame >= this.#available || next >= this.#available) return;
    this.#moveTo(next * step);
    this.#onChange();
  };
}

/** Generations until the tape reads the same again. */
export function loopOf(plan: Pick<LoopPlan, 'columns'>): number {
  return plan.columns * PERIOD;
}
