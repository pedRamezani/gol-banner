import type { Plugin } from 'vite';
import { getPixel } from './src/ticker/bitmap.ts';
import { setText } from './src/ticker/font.ts';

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
          theme === 'dark' ? '#0c100e' : '#fbfcfb';
      };
      window.applyTheme();
      document.documentElement.classList.toggle('embedded', window.parent !== window);
      document.documentElement.classList.toggle(
        'banner-only',
        new URLSearchParams(location.hash.slice(1)).get('view') === 'banner',
      );
    `;

const FONT = '/node_modules/@fontsource-variable/recursive/files/recursive-latin-mono-normal.woff2';

const HEAD = `<meta name="theme-color" content="#fbfcfb" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="preload" href="${FONT}" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="/src/styles/app.css" />
    <script>${EARLY_SCRIPT}</script>`;

/** Words in the lettering that the machine prints, for titles. Screen readers get the text. */
function pixelText(text: string): string {
  const bitmap = setText(text, 'light');
  let path = '';
  for (let y = 0; y < bitmap.rows; y++) {
    for (let x = 0; x < bitmap.columns; x++) {
      if (getPixel(bitmap, x, y)) path += `M${String(x)} ${String(y)}h1v1h-1z`;
    }
  }
  const size = `width="${String(bitmap.columns)}" height="${String(bitmap.rows)}"`;
  return `<svg class="pixel-text" viewBox="0 0 ${String(bitmap.columns)} ${String(bitmap.rows)}" ${size} style="--columns: ${String(bitmap.columns)}" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg><span class="visually-hidden">${text}</span>`;
}

/**
 * What the pages share stands at the outer ends, so it keeps its place from one page to the other:
 * the buttons of a page are between them. `data-carry` links take the settings after the # along, see
 * `src/ui/shell.ts`.
 */
function header(file: string, actions: string): string {
  // The name of the site is the title of the editor. Other pages have their own.
  const name = file === 'index.html' ? 'h1' : 'p';
  const links = PAGES.map(
    (page) =>
      `<li><a href="${page.href}" data-carry${page.file === file ? ' aria-current="page"' : ''}>${page.name}</a></li>`,
  ).join('\n          ');
  return `<header class="bar">
      <div class="brand">
        <${name} class="wordmark">
          <a href="./" data-carry><img src="/favicon.svg" alt="" width="28" height="28" /><span class="wordmark-name">${pixelText('GoL Banner')}</span></a>
        </${name}>
        <p class="tagline">A living ticker for your words.</p>
      </div>
      <nav aria-label="Pages">
        <ul>
          ${links}
        </ul>
      </nav>
      <div class="bar-actions">
        <div class="page-actions">
        ${actions}
        </div>
        <button type="button" class="icon-button" id="theme" data-icon="monitor" aria-label="Theme" title="Theme"></button>
      </div>
    </header>`;
}

const FOOTER = `<footer class="credits">
      <p>
        Based on the ticker from <a href="https://golly.sourceforge.io/">Golly</a>, by Brice Due,
        Dave Greene and Alan Hensel.
      </p>
      <p><a href="./how-it-works.html" data-carry>How it works, and the full credits</a></p>
    </footer>`;

/**
 * Puts what the pages share in place of comments: `<!-- shell:head -->`, `<!-- shell:header -->`,
 * whose comment may hold the buttons of the page, and `<!-- shell:footer -->`. The words in
 * `<!-- shell:pixels Some words -->` become pixels.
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
          .replace(/<!-- shell:pixels (.*?) -->/, (_, text: string) => pixelText(text))
          .replace('<!-- shell:footer -->', () => FOOTER);
      },
    },
  };
}
