import type { Palette } from '../render/color';
import type { Crop, FieldInfo } from '../render/raster';
import type { Video } from '../render/video';
import type { TickerOptions } from '../ticker/build';
import type { LoopPlan } from '../ticker/plan';

/** What a GIF or a video should look like. */
export interface DrawRequest {
  readonly crop: Crop;
  readonly cellsPerDot: number;
  readonly scale: number;
  readonly palette: Palette;
  /** Hundredths of a second per frame. */
  readonly delay: number;
}

export type ToWorker =
  | {
      readonly type: 'run';
      readonly run: number;
      readonly ticker: TickerOptions;
      readonly plan: LoopPlan;
    }
  | { readonly type: 'gif' | 'video'; readonly run: number; readonly request: DrawRequest };

export type FromWorker =
  | { readonly type: 'field'; readonly run: number; readonly field: FieldInfo }
  | { readonly type: 'frames'; readonly run: number; readonly frames: readonly Uint32Array[] }
  | { readonly type: 'done'; readonly run: number }
  | { readonly type: 'gif'; readonly run: number; readonly data: Uint8Array<ArrayBuffer> }
  | { readonly type: 'video'; readonly run: number; readonly video: Video }
  /** The share of the video that is drawn, from 0 to 1. */
  | { readonly type: 'progress'; readonly run: number; readonly share: number }
  | { readonly type: 'failed'; readonly run: number; readonly task: 'run' | 'gif' | 'video' };
