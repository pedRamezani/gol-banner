import type { FieldInfo } from '../render/raster';
import type { TickerOptions } from '../ticker/build';
import type { LoopPlan } from '../ticker/plan';
import type { FromWorker, GifRequest, ToWorker } from '../worker/protocol';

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

  constructor(listeners: Listeners) {
    this.#listeners = listeners;
    this.#worker.addEventListener('message', (event: MessageEvent<FromWorker>) => {
      this.#receive(event.data);
    });
    this.#worker.addEventListener('error', () => {
      this.#gif?.reject(new Error('The simulation stopped'));
      this.#gif = null;
      listeners.onFail();
    });
  }

  start(ticker: TickerOptions, plan: LoopPlan): void {
    this.#id++;
    this.#plan = plan;
    this.#run = null;
    this.#gif?.reject(new Error('The banner changed while the GIF was being drawn'));
    this.#gif = null;
    this.#send({ type: 'run', run: this.#id, ticker, plan });
  }

  gif(request: GifRequest): Promise<Uint8Array<ArrayBuffer>> {
    this.#gif = Promise.withResolvers();
    this.#send({ type: 'gif', run: this.#id, request });
    return this.#gif.promise;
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
      case 'failed':
        if (message.task === 'run') this.#listeners.onFail();
        else this.#gif?.reject(new Error('The GIF could not be drawn'));
        break;
      case 'done':
        break;
    }
  }
}
