import { encodeRle } from '../life/rle';
import { backdrop } from '../render/color';
import { pictureSize } from '../render/raster';
import { canEncodeVideo } from '../render/video';
import { PERIOD } from '../ticker/machine';
import type { DrawRequest } from '../worker/protocol';
import { byId, context2d, copyText, download, radios } from './dom';
import { setIcon } from './icons';
import { SCALES, type Settings } from './settings';
import type { Run, Simulation } from './simulation';

/** Where sites start to reject a GIF: the limits X documents, in pixels, frames and both. */
const GIF_LIMITS = { width: 1280, height: 1080, frames: 350, pixels: 300_000_000 };
const FORMATS = ['gif', 'video', 'png', 'rle'] as const;
export type Format = (typeof FORMATS)[number];
const NAMES: Readonly<Record<Format, string>> = {
  gif: 'GIF',
  video: 'video',
  png: 'PNG',
  rle: 'RLE',
};
const number = new Intl.NumberFormat('en');

/** The panel that saves or copies the banner, and what it says about the result. */
export class Exports {
  readonly #simulation: Simulation;
  /** The banner at one pixel per dot. */
  readonly #picture: HTMLCanvasElement;
  readonly #size = byId('export-size', HTMLElement);
  readonly #warning = byId('export-warning', HTMLElement);
  readonly #status = byId('export-status', HTMLElement);
  readonly #download = byId('download', HTMLButtonElement);
  readonly #copyRle = byId('copy-rle', HTMLButtonElement);
  #settings: Settings;
  #run: Run | null = null;
  #ready = false;
  #format: Format = 'gif';
  /** What the worker is drawing. It draws one file at a time. */
  #drawing: Format | null = null;
  /** How much of the video is done, from 0 to 1. */
  #share = 0;

  constructor(simulation: Simulation, picture: HTMLCanvasElement, settings: Settings) {
    this.#simulation = simulation;
    this.#picture = picture;
    this.#settings = settings;
    for (const radio of radios('format')) {
      // Browsers may restore the format of an earlier visit.
      radio.checked = radio.value === this.#format;
      radio.addEventListener('change', () => {
        this.#format = FORMATS.find((format) => format === radio.value) ?? this.#format;
        this.#sync();
      });
    }
    this.#download.addEventListener('click', () => {
      this.#start();
    });
    this.#copyRle.addEventListener('click', () => {
      copyText(this.#copyRle, () => this.#pattern(), 'Copy RLE', this.#status);
    });
    void canEncodeVideo().then((can) => {
      byId('format-video', HTMLElement).hidden = !can;
    });
  }

  /**
   * Take over the current settings.
   *
   * @param run What there is to export, or null for an empty tape.
   * @param ready Whether the run is finished and shows these settings.
   */
  sync(settings: Settings, run: Run | null, ready: boolean): void {
    this.#settings = settings;
    this.#run = run;
    this.#ready = ready && run !== null;
    this.#sync();
  }

  #sync(): void {
    const format = this.#format;
    const isPicture = format !== 'rle';
    // Both keep their room, so the panel is as high for every format.
    byId('scale-field', HTMLElement).classList.toggle('away', !isPicture);
    byId('rle-note', HTMLElement).classList.toggle('away', isPicture);
    this.#copyRle.hidden = isPicture;
    this.#copyRle.disabled = !this.#ready;
    const busy = this.#drawing !== null && (format === 'gif' || format === 'video');
    this.#download.disabled = !this.#ready || busy;
    this.#syncLabel();

    const run = this.#run;
    for (const scale of SCALES) {
      const { width, height } = run
        ? pictureSize(run.field, { ...this.#settings, scale })
        : { width: 0, height: 0 };
      write(
        byId(`scale-${String(scale)}`, HTMLElement),
        run ? `${dots(width)} × ${dots(height)}` : '',
      );
    }
    const { size, warning } = run
      ? describeExport(format, this.#settings, run)
      : { size: '', warning: '' };
    write(this.#size, size);
    write(this.#warning, warning);
  }

  /** On the button and not in the status, which would read out every step. */
  #syncLabel(): void {
    let label = `Download ${NAMES[this.#format]}`;
    if (this.#drawing === this.#format) {
      const done = this.#format === 'video' ? ` ${String(Math.floor(this.#share * 100))}%` : '';
      label = `Drawing${done}`;
    }
    if (this.#download.textContent.trim() !== label) setIcon(this.#download, 'download', label);
  }

  #start(): void {
    switch (this.#format) {
      case 'gif':
        void this.#save('gif', async (request) => {
          const data = await this.#simulation.gif(request);
          return { data, type: 'image/gif', extension: 'gif' };
        });
        break;
      case 'video':
        void this.#save('video', async (request) => {
          const { data, container } = await this.#simulation.video(request, (share) => {
            this.#share = share;
            this.#syncLabel();
          });
          return { data, type: `video/${container}`, extension: container };
        });
        break;
      case 'png':
        this.#savePng();
        break;
      case 'rle':
        download(this.#pattern(), 'text/plain', this.#filename('rle'));
        this.#status.textContent = `Saved ${this.#filename('rle')}`;
        break;
    }
  }

  async #save(
    format: Format,
    draw: (
      request: DrawRequest,
    ) => Promise<{ data: Uint8Array<ArrayBuffer>; type: string; extension: string }>,
  ): Promise<void> {
    if (!this.#run) return;
    const { crop, cellsPerDot, scale, palette } = this.#settings;
    // The settings may move on while the file is drawn.
    const name = this.#filename('');
    const focused = document.activeElement === this.#download;
    this.#drawing = format;
    this.#share = 0;
    this.#sync();
    this.#status.textContent = `Drawing the ${NAMES[format]}`;
    try {
      const { data, type, extension } = await draw({
        crop,
        cellsPerDot,
        scale,
        palette,
        delay: this.#run.plan.delay,
      });
      download(data, type, name + extension);
      const size = number.format(Math.ceil(data.length / 1024));
      this.#status.textContent = `Saved ${name}${extension}, ${size} KB`;
    } catch (error) {
      this.#status.textContent =
        error instanceof Error ? error.message : `The ${NAMES[format]} failed`;
    }
    this.#drawing = null;
    this.#sync();
    // Browsers take the focus from a button that gets disabled.
    if (focused && document.activeElement === document.body) this.#download.focus();
  }

  #savePng(): void {
    const { width, height } = this.#picture;
    const { scale } = this.#settings;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = context2d(canvas);
    context.imageSmoothingEnabled = false;
    context.drawImage(this.#picture, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        this.#status.textContent = 'The PNG failed';
        return;
      }
      download(blob, 'image/png', this.#filename('png'));
      this.#status.textContent = `Saved ${this.#filename('png')}`;
    });
  }

  /** The machine as an RLE file, at the start of the loop. */
  #pattern(): string {
    const start = this.#run?.frames[0];
    if (!this.#run || !start) throw new Error('There is no pattern yet');
    const { field, plan } = this.#run;
    const { drawing, text } = this.#settings;
    return encodeRle(start, field.width, field.height, [
      drawing ? 'Ticker made with GoL Banner' : `Ticker made with GoL Banner: ${text}`,
      `The tape repeats every ${String(plan.columns * PERIOD)} generations.`,
      'Based on GollyTicker-Take4 by Brice Due (2005), modified by Dave Greene (2006).',
      'Memory loops from the Decimal Counter by Alan Hensel (1994).',
    ]);
  }

  #filename(extension: string): string {
    const slug = this.#settings.text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return `${this.#settings.drawing || slug === '' ? 'gol-banner' : slug}.${extension}`;
  }
}

function dots(count: number): string {
  // Without a separator, as image programs write it.
  return String(count);
}

/** Screen readers may repeat a text that is written again, even if it is the same. */
function write(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** The size and duration of a file, and what to know before making it. */
export function describeExport(
  format: Format,
  settings: Pick<Settings, 'crop' | 'cellsPerDot' | 'scale' | 'palette'>,
  { field, plan }: Pick<Run, 'field' | 'plan'>,
): { size: string; warning: string } {
  if (format === 'rle') {
    const cells = `${number.format(field.width)} × ${number.format(field.height)} cells`;
    return { size: cells, warning: '' };
  }
  const { width, height } = pictureSize(field, settings);
  const pixels = `${dots(width)} × ${dots(height)} pixels`;
  if (format === 'png') return { size: `${pixels}, the picture on show`, warning: '' };
  const { frames, delay } = plan;
  const seconds = number.format(Math.round((frames * delay) / 10) / 10);
  const size = `${pixels}, ${seconds} seconds`;
  const { cells, background } = settings.palette;
  if (format === 'video') {
    const color = backdrop(cells) === '#ffffff' ? 'white' : 'black';
    return { size, warning: background === null ? `Videos get a ${color} background.` : '' };
  }
  if (width > GIF_LIMITS.width || height > GIF_LIMITS.height) {
    return { size, warning: 'Some sites reject GIFs this large.' };
  }
  const isLong = frames > GIF_LIMITS.frames || width * height * frames > GIF_LIMITS.pixels;
  return { size, warning: isLong ? 'Some sites reject GIFs this long.' : '' };
}
