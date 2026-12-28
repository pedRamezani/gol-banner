import { encodeRle } from '../life/rle';
import { backdrop } from '../render/color';
import { pictureSize } from '../render/raster';
import { canEncodeVideo } from '../render/video';
import { PERIOD } from '../ticker/machine';
import type { DrawRequest } from '../worker/protocol';
import { byId, context2d, copyText, download } from './dom';
import { setIcon } from './icons';
import type { Settings } from './settings';
import type { Run, Simulation } from './simulation';

/** Where sites start to reject a GIF: the limits X documents, in pixels, frames and both. */
const GIF_LIMITS = { width: 1280, height: 1080, frames: 350, pixels: 300_000_000 };
const VIDEO_ICON = 'movie';
const number = new Intl.NumberFormat('en');

/** The buttons that save or copy the banner, and what they say about the result. */
export class Exports {
  readonly #simulation: Simulation;
  /** The banner at one pixel per dot. */
  readonly #picture: HTMLCanvasElement;
  readonly #size = byId('export-size', HTMLElement);
  readonly #status = byId('export-status', HTMLElement);
  readonly #gif = byId('save-gif', HTMLButtonElement);
  readonly #video = byId('save-video', HTMLButtonElement);
  readonly #png = byId('save-png', HTMLButtonElement);
  readonly #rle = byId('save-rle', HTMLButtonElement);
  readonly #copyRle = byId('copy-rle', HTMLButtonElement);
  #settings: Settings;
  #run: Run | null = null;
  #ready = false;
  /** Whether the worker is drawing a file. It draws one at a time. */
  #drawing = false;

  constructor(simulation: Simulation, picture: HTMLCanvasElement, settings: Settings) {
    this.#simulation = simulation;
    this.#picture = picture;
    this.#settings = settings;
    this.#gif.addEventListener('click', () => {
      void this.#save(this.#gif, 'GIF', async (request) => {
        const data = await simulation.gif(request);
        return { data, type: 'image/gif', extension: 'gif' };
      });
    });
    this.#video.addEventListener('click', () => {
      void this.#saveVideo();
    });
    this.#png.addEventListener('click', () => {
      this.#savePng();
    });
    this.#rle.addEventListener('click', () => {
      download(this.#pattern(), 'text/plain', this.#filename('rle'));
    });
    this.#copyRle.addEventListener('click', () => {
      copyText(this.#copyRle, () => this.#pattern(), 'Copy RLE');
    });
    void canEncodeVideo().then((can) => {
      this.#video.hidden = !can;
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
    this.#syncButtons();
    const text = run === null ? '' : describeExport(settings, run);
    if (this.#size.textContent !== text) this.#size.textContent = text;
  }

  #syncButtons(): void {
    for (const button of [this.#png, this.#rle, this.#copyRle]) button.disabled = !this.#ready;
    for (const button of [this.#gif, this.#video]) button.disabled = !this.#ready || this.#drawing;
  }

  async #saveVideo(): Promise<void> {
    await this.#save(this.#video, 'video', async (request) => {
      const { data, container } = await this.#simulation.video(request, (share) => {
        // On the button and not in the status, which would read out every step.
        setIcon(this.#video, VIDEO_ICON, `Video ${String(Math.floor(share * 100))}%`);
      });
      return { data, type: `video/${container}`, extension: container };
    });
    setIcon(this.#video, VIDEO_ICON, 'Video');
  }

  async #save(
    button: HTMLButtonElement,
    kind: string,
    draw: (
      request: DrawRequest,
    ) => Promise<{ data: Uint8Array<ArrayBuffer>; type: string; extension: string }>,
  ): Promise<void> {
    if (!this.#run) return;
    const { crop, cellsPerDot, scale, palette } = this.#settings;
    // The settings may move on while the file is drawn.
    const name = this.#filename('');
    const focused = document.activeElement === button;
    this.#drawing = true;
    this.#syncButtons();
    this.#status.textContent = `Drawing the ${kind}`;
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
      this.#status.textContent = error instanceof Error ? error.message : `The ${kind} failed`;
    }
    this.#drawing = false;
    this.#syncButtons();
    // Browsers take the focus from a button that gets disabled.
    if (focused && document.activeElement === document.body) button.focus();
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
      if (blob) download(blob, 'image/png', this.#filename('png'));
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

/** The size and duration of the files, and what to know before drawing them. */
export function describeExport(
  settings: Pick<Settings, 'crop' | 'cellsPerDot' | 'scale' | 'palette'>,
  { field, plan }: Pick<Run, 'field' | 'plan'>,
): string {
  const { width, height } = pictureSize(field, settings);
  const { frames, delay } = plan;
  const seconds = number.format(Math.round((frames * delay) / 10) / 10);
  const notes = [`${number.format(width)} × ${number.format(height)} pixels, ${seconds} seconds.`];
  if (width > GIF_LIMITS.width || height > GIF_LIMITS.height) {
    notes.push('Some sites reject GIFs this large.');
  } else if (frames > GIF_LIMITS.frames || width * height * frames > GIF_LIMITS.pixels) {
    notes.push('Some sites reject GIFs this long.');
  }
  const { cells, background } = settings.palette;
  if (background === null) {
    const color = backdrop(cells) === '#ffffff' ? 'white' : 'black';
    notes.push(`Videos get a ${color} background.`);
  }
  return notes.join(' ');
}
