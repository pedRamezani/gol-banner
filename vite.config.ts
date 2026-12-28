import icons from 'unplugin-icons/vite';
import { defineConfig } from 'vitest/config';
import { linkPreview } from './link-preview.ts';
import { siteShell } from './site-shell.ts';

export default defineConfig({
  // Relative paths, so the build works at a domain root and in a sub-folder.
  base: './',
  plugins: [siteShell(), icons({ compiler: 'raw', scale: 1 }), linkPreview(process.env.SITE_URL)],
  worker: { format: 'es' },
  build: { rolldownOptions: { input: ['index.html', 'how-it-works.html'] } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
});
