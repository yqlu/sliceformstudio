import type { ImageMetadata } from 'astro';

const files = import.meta.glob<{ default: ImageMetadata }>('./pictures/**/*.avif', { eager: true });
const clips = import.meta.glob<{ default: string }>('./pictures/**/*.webm', { eager: true, query: '?url' });

/** A picture of the app. `name` is that of its scene in tools/pictures. */
export function picture(name: string): ImageMetadata {
  const file = files[`./pictures/${name}.avif`];
  // This stops the build.
  if (!file) throw new Error(`There is no picture ${name}. Make it with: npm run pictures -- ${name}`);
  return file.default;
}

/** The address of a clip. Its first picture has the same name. */
export function clip(name: string): string {
  const file = clips[`./pictures/${name}.webm`];
  if (!file) throw new Error(`There is no clip ${name}. Make it with: npm run pictures -- ${name}`);
  return file.default;
}
