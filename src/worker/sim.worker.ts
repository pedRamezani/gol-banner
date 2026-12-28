import { parseHexColor } from '../render/color';
import { encodeGif } from '../render/gif';
import { cropRect, enlarge, rasterize, type FieldInfo, type Raster } from '../render/raster';
import { buildTicker } from '../ticker/build';
import type { FromWorker, GifRequest, ToWorker } from './protocol';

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

scope.addEventListener('message', ({ data }) => {
  if (data.type === 'run') {
    void simulate(data).catch(() => {
      scope.postMessage({ type: 'failed', run: data.run, task: 'run' });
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

function drawGif(
  info: FieldInfo,
  source: readonly Uint32Array[],
  request: GifRequest,
): Uint8Array<ArrayBuffer> {
  const rect = cropRect(info, request.crop);
  const draw = (cells: Uint32Array): Raster =>
    enlarge(rasterize(cells, info.width, rect, request.cellsPerDot), request.scale);
  function* rasters(): Generator<Raster> {
    for (const cells of source) yield draw(cells);
  }
  return encodeGif(rasters(), {
    width: Math.ceil(rect.width / request.cellsPerDot) * request.scale,
    height: Math.ceil(rect.height / request.cellsPerDot) * request.scale,
    background: parseHexColor(request.palette.background),
    foreground: parseHexColor(request.palette.cells),
    delay: request.delay,
  });
}
