import type { LoopPlan } from '../ticker/plan';
import { PERIOD } from '../ticker/machine';

/** How far playback may fall behind before it stops trying to catch up. */
const MAX_LAG_MS = 100;

/** Steps through frames that may still be arriving. */
export class Player {
  playing: boolean;
  /** May lie ahead of the frames that have arrived. */
  frame = 0;
  readonly #onFrame: () => void;
  #available = 0;
  #plan: LoopPlan | null = null;
  /**
   * The position last played or picked, on the loop it belonged to. Every new plan
   * is mapped from here, so rounding to its frames does not add up.
   */
  #anchor = { generation: 0, loop: 1 };
  #due = 0;

  constructor(playing: boolean, onFrame: () => void) {
    this.playing = playing;
    this.#onFrame = onFrame;
    requestAnimationFrame(this.#tick);
  }

  /** Tell the player how much of a run has arrived. A new plan means a new run. */
  setProgress(available: number, plan: LoopPlan): void {
    this.#available = available;
    if (plan === this.#plan) return;
    this.#plan = plan;
    if (this.playing) this.#moveTo(Math.min(this.frame, available - 1));
    else this.frame = this.#anchoredFrame(plan);
  }

  seek(frame: number): void {
    if (!this.#plan) return;
    this.#moveTo(Math.max(0, Math.min(frame, this.#plan.frames - 1)));
    this.#onFrame();
  }

  /** The same generation, or the same share of a loop with another length. */
  #anchoredFrame({ columns, step, frames }: LoopPlan): number {
    const { generation, loop } = this.#anchor;
    const next = columns * PERIOD;
    const target = next === loop ? generation : (generation / loop) * next;
    return Math.round(target / step) % frames;
  }

  #moveTo(frame: number): void {
    this.frame = frame;
    if (!this.#plan) return;
    const { columns, step } = this.#plan;
    this.#anchor = { generation: frame * step, loop: columns * PERIOD };
  }

  readonly #tick = (now: number): void => {
    requestAnimationFrame(this.#tick);
    if (!this.playing || !this.#plan || now < this.#due) return;
    // Counting from when the frame was due keeps the average right on any screen.
    const from = now - this.#due > MAX_LAG_MS ? now : this.#due;
    this.#due = from + this.#plan.delay * 10;
    const next = (this.frame + 1) % this.#plan.frames;
    if (this.frame >= this.#available || next >= this.#available) return;
    this.#moveTo(next);
    this.#onFrame();
  };
}
