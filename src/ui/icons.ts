import down from '~icons/pixelarticons/arrow-down';
import left from '~icons/pixelarticons/arrow-left';
import right from '~icons/pixelarticons/arrow-right';
import up from '~icons/pixelarticons/arrow-up';
import arrows from '~icons/pixelarticons/arrows-horizontal';
import check from '~icons/pixelarticons/check';
import chevron from '~icons/pixelarticons/chevron-down';
import back from '~icons/pixelarticons/chevron-left';
import forward from '~icons/pixelarticons/chevron-right';
import code from '~icons/pixelarticons/code';
import collapse from '~icons/pixelarticons/collapse';
import copy from '~icons/pixelarticons/copy';
import download from '~icons/pixelarticons/download';
import edit from '~icons/pixelarticons/edit';
import external from '~icons/pixelarticons/external-link';
import grid from '~icons/pixelarticons/grid-3x3';
import image from '~icons/pixelarticons/image';
import artwork from '~icons/pixelarticons/image-new';
import movie from '~icons/pixelarticons/movie';
import pause from '~icons/pixelarticons/pause';
import play from '~icons/pixelarticons/play';
import redo from '~icons/pixelarticons/redo';
import reload from '~icons/pixelarticons/reload';
import scale from '~icons/pixelarticons/scale';
import trash from '~icons/pixelarticons/trash';
import undo from '~icons/pixelarticons/undo';

/** Pixelarticons from Iconify, inlined at build time. */
const ICONS = {
  arrows,
  artwork,
  back,
  check,
  chevron,
  code,
  collapse,
  copy,
  down,
  download,
  edit,
  external,
  forward,
  grid,
  image,
  left,
  movie,
  pause,
  play,
  redo,
  reload,
  right,
  scale,
  trash,
  undo,
  up,
} as const;
export type IconName = keyof typeof ICONS;

/** A decorative icon: whatever it sits in must carry the label. */
export function createIcon(name: IconName): Element {
  const template = document.createElement('template');
  template.innerHTML = ICONS[name];
  const icon = template.content.firstElementChild;
  if (!icon) throw new Error(`The icon ${name} is empty`);
  icon.setAttribute('aria-hidden', 'true');
  icon.classList.add('icon');
  return icon;
}

/** Replace a button's icon and, if given, its text. */
export function setIcon(button: HTMLElement, name: IconName, label?: string): void {
  button.querySelector('.icon')?.remove();
  if (label !== undefined) button.textContent = label;
  button.prepend(createIcon(name));
}

/** Give every element with a `data-icon` its icon. */
export function placeIcons(): void {
  for (const element of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    const name = element.dataset.icon;
    if (name !== undefined && name in ICONS) setIcon(element, name as IconName);
  }
}
