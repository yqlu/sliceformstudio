import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://www.sliceformstudio.com',
  output: 'static',
  // public/ holds the legacy source until cutover, so Astro must not use its default folder.
  publicDir: './static',
  outDir: './dist',
  // Keep the legacy URLs: /gallery.html, /app.html?template=...
  build: { format: 'file' },
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
});
