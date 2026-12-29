import { byId } from './dom';
import { setIconLabel, type IconName } from './icons';

declare global {
  interface Window {
    /** Shows the theme of the switch, or else of the system. Defined in `site-shell.ts`. */
    applyTheme: () => void;
  }
}

const KEY = 'theme';
const CHOICES = ['system', 'light', 'dark'] as const;
type Choice = (typeof CHOICES)[number];
const LOOKS: Readonly<Record<Choice, readonly [IconName, string]>> = {
  system: ['monitor', 'Theme: same as system'],
  light: ['sun', 'Theme: light'],
  dark: ['moon', 'Theme: dark'],
};

/** Sent to the document after the theme changed, for what is drawn on a canvas. */
export const THEME_EVENT = 'themechange';

/** The choice for this page view, for when the browser does not let pages store anything. */
let choice = stored();

/** Wire the button in the header, which goes from one choice to the next. The choice stays in this browser and out of the links. */
export function setUpTheme(): void {
  const button = byId('theme', HTMLButtonElement);
  const sync = (): void => {
    window.applyTheme();
    // Without storage, `applyTheme` only knows the system.
    if (choice !== 'system') document.documentElement.dataset.theme = choice;
    const [icon, label] = LOOKS[choice];
    setIconLabel(button, icon, label);
    document.dispatchEvent(new Event(THEME_EVENT));
  };
  button.addEventListener('click', () => {
    choice = CHOICES[(CHOICES.indexOf(choice) + 1) % CHOICES.length] ?? 'system';
    try {
      if (choice === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, choice);
    } catch {
      // The choice then only holds for this page view.
    }
    sync();
  });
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

function stored(): Choice {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}
