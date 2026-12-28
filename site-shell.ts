import type { Plugin } from 'vite';

/** The page a header is for. Both are listed in every header, and the current one is marked. */
const PAGES = [
  { file: 'index.html', href: './', name: 'Editor' },
  { file: 'how-it-works.html', href: './how-it-works.html', name: 'How it works' },
] as const;

/**
 * Runs before the first paint, so the page never flashes in the other theme and the editor never
 * shows up in a banner-only view. `src/ui/theme.ts` calls `applyTheme` again when something changes.
 */
const EARLY_SCRIPT = `
      window.applyTheme = () => {
        let choice = null;
        try {
          choice = localStorage.getItem('theme');
        } catch {
          // Without storage the page follows the system.
        }
        const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        const theme = choice === 'light' || choice === 'dark' ? choice : system;
        document.documentElement.dataset.theme = theme;
        document.querySelector('meta[name="theme-color"]').content =
          theme === 'dark' ? '#101418' : '#eef1f2';
      };
      window.applyTheme();
      document.documentElement.classList.toggle('embedded', window.parent !== window);
      document.documentElement.classList.toggle(
        'banner-only',
        new URLSearchParams(location.hash.slice(1)).get('view') === 'banner',
      );
    `;

const FONTS = [
  'golos-text/files/golos-text-latin-wght-normal.woff2',
  'pixelify-sans/files/pixelify-sans-latin-wght-normal.woff2',
];

const HEAD = `<meta name="theme-color" content="#eef1f2" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    ${FONTS.map((file) => `<link rel="preload" href="/node_modules/@fontsource-variable/${file}" as="font" type="font/woff2" crossorigin />`).join('\n    ')}
    <link rel="stylesheet" href="/src/styles/app.css" />
    <script>${EARLY_SCRIPT}</script>`;

/** `data-carry` links take the settings after the # along, see `src/ui/shell.ts`. */
function header(file: string, actions: string): string {
  // The name of the site is the title of the editor. Other pages have their own.
  const name = file === 'index.html' ? 'h1' : 'p';
  const links = PAGES.map(
    (page) =>
      `<li><a href="${page.href}" data-carry${page.file === file ? ' aria-current="page"' : ''}>${page.name}</a></li>`,
  ).join('\n          ');
  return `<header class="bar">
      <${name} class="wordmark">
        <a href="./" data-carry><img src="/favicon.svg" alt="" width="32" height="32" /><span>GoL Banner</span></a>
      </${name}>
      <p class="tagline">Your words, printed by a machine that runs on Conway’s Game of Life.</p>
      <nav aria-label="Pages">
        <ul>
          ${links}
        </ul>
      </nav>
      <div class="bar-actions">
        <button type="button" class="icon-button" id="theme" data-icon="monitor" popovertarget="theme-panel" aria-label="Theme" title="Theme"></button>
        ${actions}
      </div>
    </header>
    <div class="pop theme-panel" id="theme-panel" popover role="dialog" aria-label="Theme">
      <div class="segments" role="radiogroup" aria-label="Theme">
        <label><input type="radio" name="theme" value="system" /><span>System</span></label>
        <label><input type="radio" name="theme" value="light" /><span>Light</span></label>
        <label><input type="radio" name="theme" value="dark" /><span>Dark</span></label>
      </div>
    </div>`;
}

const FOOTER = `<footer class="credits">
      <p>
        Based on the ticker from <a href="https://golly.sourceforge.io/">Golly</a>, by Brice Due,
        Dave Greene and Alan Hensel.
      </p>
      <p><a href="./how-it-works.html" data-carry>How it works, and the full credits</a></p>
    </footer>`;

/**
 * Puts what the pages share in place of three comments: `<!-- shell:head -->`,
 * `<!-- shell:header -->`, whose comment may hold the buttons of the page, and
 * `<!-- shell:footer -->`.
 */
export function siteShell(): Plugin {
  return {
    name: 'site-shell',
    transformIndexHtml: {
      // Before Vite looks for the files a page links to.
      order: 'pre',
      handler: (html, { path }) => {
        const file = path.endsWith('how-it-works.html') ? 'how-it-works.html' : 'index.html';
        return html
          .replace('<!-- shell:head -->', () => HEAD)
          .replace(/<!-- shell:header\s([\s\S]*?)-->/, (_, actions: string) =>
            header(file, actions.trim()),
          )
          .replace('<!-- shell:footer -->', () => FOOTER);
      },
    },
  };
}
