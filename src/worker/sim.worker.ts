import { backdrop, parseHexColor } from '../render/color';
import { encodeGif, type GifOptions } from '../render/gif';
import {
  cropRect,
  enlarge,
  pictureSize,
  rasterize,
  type FieldInfo,
  type Raster,
} from '../render/raster';
import { encodeVideo, type Video } from '../render/video';
import { buildTicker } from '../ticker/build';
import type { DrawRequest, FromWorker, ToWorker } from './protocol';

/** How long to simulate before looking for newer messages. */
const SLICE_MS = 30;

interface WorkerScope {
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<ToWorker>) => void): void;
}
const scope = globalThis as unknown as WorkerScope;

let current = 0;
let field: FieldInfo | null = null;
let frames: Uint32Array[] = [];
let videoJob = new AbortController();

scope.addEventListener('message', ({ data }) => {
  if (data.type === 'run') {
    void simulate(data).catch(() => {
      scope.postMessage({ type: 'failed', run: data.run, task: 'run' });
    });
    return;
  }
  if (data.type === 'video') {
    void sendVideo(data.run, data.request).catch(() => {
      scope.postMessage({ type: 'failed', run: data.run, task: 'video' });
    });
    return;
  }
  try {
    if (data.run !== current || field === null) throw new Error('That run is gone');
    const gif = drawGif(field, frames, data.request);
    scope.postMessage({ type: 'gif', run: data.run, data: gif }, [gif.buffer]);
  } catch {
    scope.postMessage({ type: 'failed', run: data.run, task: 'gif' });
  }
});

async function simulate(message: Extract<ToWorker, { type: 'run' }>): Promise<void> {
  const { run, plan } = message;
  current = run;
  videoJob.abort();
  frames = [];
  const ticker = buildTicker(message.ticker);
  field = { width: ticker.field.width, height: ticker.field.height, tape: ticker.tape };
  scope.postMessage({ type: 'field', run, field });

  let sent = 0;
  let sliceStart = performance.now();
  while (frames.length < plan.frames) {
    if (frames.length > 0) ticker.field.step(plan.step);
    frames.push(ticker.field.cells());
    if (performance.now() - sliceStart > SLICE_MS) {
      scope.postMessage({ type: 'frames', run, frames: frames.slice(sent) });
      sent = frames.length;
      await new Promise((resolve) => setTimeout(resolve));
      if (isStale(run)) return;
      sliceStart = performance.now();
    }
  }
  scope.postMessage({ type: 'frames', run, frames: frames.slice(sent) });
  scope.postMessage({ type: 'done', run });
}

function isStale(run: number): boolean {
  return run !== current;
}

async function sendVideo(run: number, request: DrawRequest): Promise<void> {
  if (run !== current || field === null) throw new Error('That run is gone');
  videoJob = new AbortController();
  const video = await drawVideo(run, field, frames, request, videoJob.signal);
  scope.postMessage({ type: 'video', run, video }, [video.data.buffer]);
}

/** What GIF and video have in common. */
function drawing(
  info: FieldInfo,
  { crop, cellsPerDot, scale, palette, delay }: DrawRequest,
): Omit<GifOptions, 'transparent'> & { draw: (cells: Uint32Array) => Raster } {
  const rect = cropRect(info, crop);
  return {
    ...pictureSize(info, { crop, cellsPerDot, scale }),
    foreground: parseHexColor(palette.cells),
    background: parseHexColor(palette.background ?? backdrop(palette.cells)),
    delay,
    draw: (cells: Uint32Array): Raster =>
      enlarge(rasterize(cells, info.width, rect, cellsPerDot), scale),
  };
}

function drawGif(
  info: FieldInfo,
  source: readonly Uint32Array[],
  request: DrawRequest,
): Uint8Array<ArrayBuffer> {
  const { draw, ...options } = drawing(info, request);
  function* rasters(): Generator<Raster> {
    for (const cells of source) yield draw(cells);
  }
  return encodeGif(rasters(), { ...options, transparent: request.palette.background === null });
}

function drawVideo(
  run: number,
  info: FieldInfo,
  source: readonly Uint32Array[],
  request: DrawRequest,
  signal: AbortSignal,
): Promise<Video> {
  const { draw, ...options } = drawing(info, request);
  return encodeVideo({
    ...options,
    frames: source.length,
    draw: (frame) => draw(source[frame] as Uint32Array),
    onProgress: (done) => {
      scope.postMessage({ type: 'progress', run, share: done / source.length });
    },
    signal,
  });
}
