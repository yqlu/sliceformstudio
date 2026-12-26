import { existsSync } from 'node:fs';
import list from './photos.json';

export type PhotoName = keyof typeof list;

export interface PhotoFiles {
  readonly src: string;
  readonly srcset: string;
}

/** The size is known even without the photos, which aren't in git: see "Photos" in the README. */
export function photo(name: PhotoName): {
  readonly width: number;
  readonly height: number;
  /** null if the photos aren't there. */
  readonly files: PhotoFiles | null;
} {
  const { width, height, widths } = list[name];
  const file = (px: number) => `/photos/${name}-${px}.webp`;
  const isThere = widths.every((px) => existsSync(`static${file(px)}`));
  const srcset = widths.map((px) => `${file(px)} ${px}w`).join(', ');
  return { width, height, files: isThere ? { src: file(Math.max(...widths)), srcset } : null };
}

/** What other sites show next to a link to this one. */
export const PREVIEW = existsSync('static/photos/preview.jpg')
  ? {
      src: '/photos/preview.jpg',
      width: 1200,
      height: 630,
      alt: 'Rows of folded red, purple and blue paper strips that cross each other and leave stars open',
    }
  : null;
