import { byId } from './dom';

const NAMES = ['message', 'look', 'motion'] as const;
type TabName = (typeof NAMES)[number];

/**
 * The groups of settings. A phone shows one at a time, behind tabs. Wider windows show them all, so
 * there they are plain sections again.
 */
export class Tabs {
  readonly #controls = byId('controls', HTMLFormElement);
  readonly #phone = matchMedia('(max-width: 40rem)');
  readonly #tabs = NAMES.map((name) => ({
    name,
    tab: byId(`tab-${name}`, HTMLButtonElement),
    panel: byId(`${name}-settings`, HTMLElement),
  }));

  constructor() {
    this.#tabs.forEach(({ name, tab }, at) => {
      tab.addEventListener('click', () => {
        this.open(name);
      });
      tab.addEventListener('keydown', (event) => {
        const last = this.#tabs.length - 1;
        const to = {
          ArrowRight: at === last ? 0 : at + 1,
          ArrowLeft: at === 0 ? last : at - 1,
          Home: 0,
          End: last,
        }[event.key];
        const next = to === undefined ? undefined : this.#tabs[to];
        if (!next) return;
        event.preventDefault();
        this.open(next.name);
        next.tab.focus();
      });
    });
    this.#phone.addEventListener('change', () => {
      this.#syncRoles();
    });
    this.#syncRoles();
    this.open('message');
  }

  open(name: TabName): void {
    this.#controls.dataset.tab = name;
    for (const { name: other, tab } of this.#tabs) {
      tab.ariaSelected = String(other === name);
      tab.tabIndex = other === name ? 0 : -1;
    }
  }

  #syncRoles(): void {
    for (const { tab, panel } of this.#tabs) {
      panel.role = this.#phone.matches ? 'tabpanel' : null;
      if (this.#phone.matches) panel.setAttribute('aria-labelledby', tab.id);
      else if (panel.dataset.title) panel.setAttribute('aria-labelledby', panel.dataset.title);
      else panel.removeAttribute('aria-labelledby');
    }
  }
}
