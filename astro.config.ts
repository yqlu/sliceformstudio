import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import { indexAddress } from './tools/indexAddress.ts';
import { licenses } from './tools/licenses.ts';
import { lightColors } from './tools/lightColors.ts';
import { preloadImports } from './tools/preloadImports.ts';

export default defineConfig({
  site: 'https://www.sliceformstudio.com',
  output: 'static',
  // public/ holds the legacy source until cutover, so Astro must not use its default folder.
  publicDir: './static',
  outDir: './dist',
  // Keep the legacy URLs: /gallery.html, /app.html?template=...
  build: { format: 'file' },
  // It covers the bottom of the canvas.
  devToolbar: { enabled: false },
  integrations: [react(), preloadImports(), indexAddress(), licenses()],
  vite: { plugins: [tailwindcss(), lightColors()] },
});
