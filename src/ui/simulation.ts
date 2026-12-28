import type { FieldInfo } from '../render/raster';
import type { TickerOptions } from '../ticker/build';
import type { LoopPlan } from '../ticker/plan';
import type { Video } from '../render/video';
import type { DrawRequest, FromWorker, ToWorker } from '../worker/protocol';

/** One simulated loop. `frames` grows until it holds `plan.frames` entries. */
export interface Run {
  readonly plan: LoopPlan;
  readonly field: FieldInfo;
  readonly frames: Uint32Array[];
}

interface Listeners {
  /** Called when a run gets its first frames, and again as more arrive. */
  readonly onProgress: (run: Run) => void;
  readonly onFail: () => void;
}

/** Owns the worker. Starting a run abandons the one before it. */
export class Simulation {
  readonly #worker = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), {
    type: 'module',
  });
  readonly #listeners: Listeners;
  #id = 0;
  #plan: LoopPlan | null = null;
  #run: Run | null = null;
  #gif: PromiseWithResolvers<Uint8Array<ArrayBuffer>> | null = null;
  #video: PromiseWithResolvers<Video> | null = null;
  #onShare: (share: number) => void = () => undefined;

  constructor(listeners: Listeners) {
    this.#listeners = listeners;
    this.#worker.addEventListener('message', (event: MessageEvent<FromWorker>) => {
      this.#receive(event.data);
    });
    this.#worker.addEventListener('error', () => {
      this.#abandon('The simulation stopped');
      listeners.onFail();
    });
  }

  start(ticker: TickerOptions, plan: LoopPlan): void {
    this.#id++;
    this.#plan = plan;
    this.#run = null;
    this.#abandon('The banner changed while the file was being drawn');
    this.#send({ type: 'run', run: this.#id, ticker, plan });
  }

  gif(request: DrawRequest): Promise<Uint8Array<ArrayBuffer>> {
    this.#gif = Promise.withResolvers();
    this.#send({ type: 'gif', run: this.#id, request });
    return this.#gif.promise;
  }

  /** Draw a video. `onShare` hears how much is done, from 0 to 1. */
  video(request: DrawRequest, onShare: (share: number) => void): Promise<Video> {
    this.#video = Promise.withResolvers();
    this.#onShare = onShare;
    this.#send({ type: 'video', run: this.#id, request });
    return this.#video.promise;
  }

  #abandon(reason: string): void {
    this.#gif?.reject(new Error(reason));
    this.#video?.reject(new Error(reason));
    this.#gif = null;
    this.#video = null;
  }

  #send(message: ToWorker): void {
    this.#worker.postMessage(message);
  }

  #receive(message: FromWorker): void {
    if (message.run !== this.#id) return;
    switch (message.type) {
      case 'field':
        if (this.#plan) this.#run = { plan: this.#plan, field: message.field, frames: [] };
        break;
      case 'frames':
        this.#run?.frames.push(...message.frames);
        if (this.#run) this.#listeners.onProgress(this.#run);
        break;
      case 'gif':
        this.#gif?.resolve(message.data);
        this.#gif = null;
        break;
      case 'video':
        this.#video?.resolve(message.video);
        this.#video = null;
        break;
      case 'progress':
        this.#onShare(message.share);
        break;
      case 'failed':
        if (message.task === 'run') this.#listeners.onFail();
        else if (message.task === 'gif') this.#abandon('The GIF could not be drawn');
        else
          this.#abandon(
            'This browser cannot make a video this large. Choose a smaller file size or less detail.',
          );
        break;
      case 'done':
        break;
    }
  }
}
