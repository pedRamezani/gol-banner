import { byId } from './dom';

const SHOW_MS = 4000;
let timer = 0;

/** Say something that belongs to no control in view. A lasting message stays until the next one. */
export function toast(message: string, lasting = false): void {
  const element = byId('toast', HTMLElement);
  clearTimeout(timer);
  element.hidden = false;
  element.textContent = message;
  if (lasting) return;
  timer = window.setTimeout(() => {
    element.hidden = true;
    element.textContent = '';
  }, SHOW_MS);
}
