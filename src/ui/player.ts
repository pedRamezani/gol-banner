import type { LoopPlan } from '../ticker/plan';

/** How far playback may fall behind before it stops trying to catch up. */
const MAX_LAG_MS = 100;

/** Steps through frames that may still be arriving. */
export class Player {
  playing: boolean;
  frame = 0;
  readonly #onFrame: () => void;
  #available = 0;
  #plan: LoopPlan | null = null;
  #due = 0;

  constructor(playing: boolean, onFrame: () => void) {
    this.playing = playing;
    this.#onFrame = onFrame;
    requestAnimationFrame(this.#tick);
  }

  /** Tell the player how much of a run has arrived. */
  setProgress(available: number, plan: LoopPlan): void {
    this.#available = available;
    this.#plan = plan;
    this.frame = Math.min(this.frame, available - 1);
  }

  seek(frame: number): void {
    this.frame = Math.max(0, Math.min(frame, this.#available - 1));
    this.#onFrame();
  }

  readonly #tick = (now: number): void => {
    requestAnimationFrame(this.#tick);
    if (!this.playing || !this.#plan || now < this.#due) return;
    // Counting from when the frame was due keeps the average right on any screen.
    const from = now - this.#due > MAX_LAG_MS ? now : this.#due;
    this.#due = from + this.#plan.delay * 10;
    const next = (this.frame + 1) % this.#plan.frames;
    if (next >= this.#available) return;
    this.frame = next;
    this.#onFrame();
  };
}
