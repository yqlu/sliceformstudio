import type { ImageMetadata } from 'astro';
import { type Mode, nameIn } from '../editor/drawing/colorModes.ts';

const files = import.meta.glob<{ default: ImageMetadata }>('./pictures/**/*.avif', { eager: true });
const clips = import.meta.glob<{ default: string }>('./pictures/**/*.webm', { eager: true, query: '?url' });

/** A picture of the app. `scene` is its name in tools/pictures. */
export function picture(scene: string, mode: Mode): ImageMetadata {
  const name = nameIn(mode, scene);
  const file = files[`./pictures/${name}.avif`];
  // This stops the build.
  if (!file) throw new Error(`There is no picture ${name}. Make it with: npm run pictures -- ${name}`);
  return file.default;
}

/** The address of a clip. Its first picture has the same name. */
export function clip(scene: string, mode: Mode): string {
  const name = nameIn(mode, scene);
  const file = clips[`./pictures/${name}.webm`];
  if (!file) throw new Error(`There is no clip ${name}. Make it with: npm run pictures -- ${name}`);
  return file.default;
}
