import icons from 'unplugin-icons/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths, so the build works at a domain root and in a sub-folder.
  base: './',
  plugins: [icons({ compiler: 'raw', scale: 1 })],
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
});
