/** Hundredths of a second per frame, on screen and in the GIF. */
export const FRAME_DELAY = 4;

/** Steps through frames that may still be arriving. */
export class Player {
  playing: boolean;
  frame = 0;
  readonly #onFrame: () => void;
  #available = 0;
  #total = 1;
  #last = 0;

  constructor(playing: boolean, onFrame: () => void) {
    this.playing = playing;
    this.#onFrame = onFrame;
    requestAnimationFrame(this.#tick);
  }

  setLength(available: number, total: number): void {
    this.#available = available;
    this.#total = total;
    this.frame = Math.min(this.frame, available - 1);
  }

  seek(frame: number): void {
    this.frame = Math.max(0, Math.min(frame, this.#available - 1));
    this.#onFrame();
  }

  readonly #tick = (now: number): void => {
    requestAnimationFrame(this.#tick);
    if (!this.playing || now - this.#last < FRAME_DELAY * 10 - 2) return;
    this.#last = now;
    const next = (this.frame + 1) % this.#total;
    if (next >= this.#available) return;
    this.frame = next;
    this.#onFrame();
  };
}
