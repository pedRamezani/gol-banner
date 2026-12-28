import { byId } from './dom';
import { setIconLabel } from './icons';
import { toast } from './toast';

/** How long the controls stay after the last sign of the user. */
const REST_MS = 2500;
const root = document.documentElement;

/**
 * The banner without the editor, filling the window. A link can ask for it, and full screen always
 * shows it. The styles hide everything else, which also takes it out of the tab order.
 */
export class Solo {
  readonly #stage = byId('stage', HTMLElement);
  readonly #banner = byId('banner', HTMLCanvasElement);
  readonly #play = byId('stage-play', HTMLButtonElement);
  readonly #toggle = byId('stage-full-screen', HTMLButtonElement);
  #linked: boolean;
  /** What the user pressed to get here, and where the page was scrolled to. */
  #origin: HTMLElement | null = null;
  #scroll = 0;
  #restTimer = 0;

  constructor(linked: boolean, onPlay: () => void) {
    this.#linked = linked;
    root.classList.toggle('banner-only', this.active);
    this.#play.addEventListener('click', onPlay);
    const open = byId('full-screen', HTMLButtonElement);
    for (const button of [open, this.#toggle]) {
      // Not on iPhones, nor in frames without permission.
      button.hidden = !document.fullscreenEnabled;
      button.addEventListener('click', () => {
        if (!this.active) this.#origin = button;
        this.#switchFullScreen().catch(() => {
          toast('This browser does not allow full screen here.');
        });
      });
    }
    const link = byId('open-banner', HTMLAnchorElement);
    const panel = byId('share-panel', HTMLElement);
    link.addEventListener('click', (event) => {
      // In a new tab, this page stays as it is.
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      // Closing the panel gives the focus back to the button that opened it.
      panel.hidePopover();
      if (document.activeElement instanceof HTMLElement) this.#origin = document.activeElement;
    });
    // In a frame, the editor belongs in a tab of its own.
    if (root.classList.contains('embedded')) byId('edit', HTMLAnchorElement).target = '_blank';
    document.addEventListener('fullscreenchange', () => {
      this.#sync();
    });
    for (const type of ['pointermove', 'pointerdown', 'keydown'] as const) {
      this.#stage.addEventListener(type, () => {
        this.#wake();
      });
    }
    this.#stage.addEventListener('pointerleave', (event) => {
      // A finger leaves with every tap.
      if (event.pointerType === 'mouse') this.#rest();
    });
    this.#syncToggle();
    // On someone else's page the controls wait to be looked for.
    if (root.classList.contains('embedded')) this.#rest();
    else this.#wake();
  }

  get active(): boolean {
    return this.#linked || document.fullscreenElement !== null;
  }

  /** Whether the address asks for the banner alone. */
  get linked(): boolean {
    return this.#linked;
  }

  set linked(linked: boolean) {
    this.#linked = linked;
    this.#sync();
  }

  setPlaying(playing: boolean): void {
    setIconLabel(this.#play, playing ? 'pause' : 'play', playing ? 'Pause' : 'Play');
    // The styles keep the controls of a paused banner in view.
    this.#stage.classList.toggle('paused', !playing);
  }

  async #switchFullScreen(): Promise<void> {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await root.requestFullscreen();
  }

  #sync(): void {
    this.#syncToggle();
    this.#wake();
    const { active } = this;
    if (root.classList.contains('banner-only') === active) return;
    if (active) this.#scroll = window.scrollY;
    root.classList.toggle('banner-only', active);
    if (active) {
      this.#banner.focus();
      return;
    }
    window.scrollTo(0, this.#scroll);
    this.#origin?.focus({ preventScroll: true });
    // The buttons next to the small banner may not be back yet.
    if (document.activeElement !== this.#origin) this.#banner.focus({ preventScroll: true });
    this.#origin = null;
  }

  #syncToggle(): void {
    const full = document.fullscreenElement !== null;
    const label = full ? 'Exit full screen' : 'Full screen';
    setIconLabel(this.#toggle, full ? 'collapse' : 'scale', label);
  }

  #wake(): void {
    this.#stage.classList.remove('resting');
    clearTimeout(this.#restTimer);
    this.#restTimer = window.setTimeout(() => {
      this.#rest();
    }, REST_MS);
  }

  #rest(): void {
    clearTimeout(this.#restTimer);
    this.#stage.classList.add('resting');
  }
}
