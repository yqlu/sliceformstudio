import { existsSync } from 'node:fs';
import list from './photos.json';

export type PhotoName = keyof typeof list;

interface PhotoSizes {
  readonly width: number;
  readonly height: number;
  readonly widths: readonly number[];
  /** Else they are WebP. */
  readonly format?: string;
}

interface PhotoFiles {
  readonly width: number;
  readonly height: number;
  /** The largest one. */
  readonly src: string;
  readonly srcset?: string;
}

/** One of the owner's photos. They aren't in git (see "Photos" in tools/README.md), and without them it is empty, but as large. */
export function photo(name: PhotoName): PhotoFiles {
  const { width, height, widths, format = 'webp' }: PhotoSizes = list[name];
  const file = (px: number) => `/photos/${name}-${px}.${format}`;
  if (!widths.every((px) => existsSync(`static${file(px)}`))) {
    const empty = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`;
    return { width, height, src: `data:image/svg+xml,${encodeURIComponent(empty)}` };
  }
  const srcset = widths.map((px) => `${file(px)} ${px}w`).join(', ');
  return { width, height, src: file(Math.max(...widths)), srcset };
}

/** What other sites show next to a link to this one. */
export const PREVIEW = existsSync('static/photos/preview.jpg')
  ? {
      src: '/photos/preview.jpg',
      width: 1200,
      height: 630,
      alt: 'A sliceform of folded red, purple and blue paper strips, with stars between them',
    }
  : null;
