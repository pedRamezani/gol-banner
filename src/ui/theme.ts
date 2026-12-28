import { byId, radios } from './dom';
import { setIconLabel, type IconName } from './icons';

declare global {
  interface Window {
    /** Shows the theme of the switch, or else of the system. Defined in `site-shell.ts`. */
    applyTheme: () => void;
  }
}

const KEY = 'theme';
const CHOICES: Readonly<Record<string, readonly [IconName, string]>> = {
  system: ['monitor', 'Theme: same as system'],
  light: ['sun', 'Theme: light'],
  dark: ['moon', 'Theme: dark'],
};

/** Sent to the document after the theme changed, for what is drawn on a canvas. */
export const THEME_EVENT = 'themechange';

/** The choice for this page view, for when the browser does not let pages store anything. */
let choice = stored();

/** Wire the switch in the header. The choice stays in this browser and out of the links. */
export function setUpTheme(): void {
  const button = byId('theme', HTMLButtonElement);
  const sync = (): void => {
    window.applyTheme();
    // Without storage, `applyTheme` only knows the system.
    if (choice !== 'system') document.documentElement.dataset.theme = choice;
    const [icon, label] = CHOICES[choice] ?? ['monitor', 'Theme'];
    setIconLabel(button, icon, label);
    for (const radio of radios('theme')) radio.checked = radio.value === choice;
    document.dispatchEvent(new Event(THEME_EVENT));
  };
  for (const radio of radios('theme')) {
    radio.addEventListener('change', () => {
      choice = radio.value;
      try {
        if (choice === 'system') localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, choice);
      } catch {
        // The choice then only holds for this page view.
      }
      sync();
    });
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', sync);
  // Another tab, or a page that the browser kept while the choice changed on the next one.
  const reread = (): void => {
    choice = stored();
    sync();
  };
  window.addEventListener('storage', reread);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) reread();
  });
  sync();
}

function stored(): string {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}
