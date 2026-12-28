import { placeIcons } from './icons';
import { setUpPanels } from './panels';
import { setUpTheme } from './theme';

/** Wire what every page has: its icons, the theme switch and the panels that open from buttons. */
export function setUpShell(): void {
  placeIcons();
  setUpPanels();
  setUpTheme();
}

/** Let the links between the pages take the settings along, or the banner would be lost. */
export function carrySettings(fragment: string): void {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-carry]')) {
    link.hash = fragment;
  }
}
