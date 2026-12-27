import { existsSync } from 'node:fs';

/** px. Most apps show links with a picture of this shape. */
export const PREVIEW_SIZE = { width: 1200, height: 630 } as const;

/** What other sites and chats show next to a link to a page. A page that no striking picture fits has none. */
const PREVIEWS = {
  home: {
    // Made by npm run photos, and not in git.
    src: '/photos/preview-home.jpg',
    alt: 'Round sliceforms of orange and red paper that hang below each other',
  },
  gallery: {
    src: '/photos/preview-gallery.jpg',
    alt: 'Two hands hold a round sliceform of red, purple and turquoise paper strips',
  },
  app: {
    // Made by npm run pictures, as are the next two.
    src: '/previews/app.jpg',
    alt: 'A star pattern, as lines in tiles at the left, and as yellow and blue strips at the right',
  },
  docs: {
    src: '/previews/docs.jpg',
    alt: 'A group of tiles with star patterns, and a red line around three that come off',
  },
  tutorial: {
    src: '/previews/tutorial.jpg',
    alt: 'Tiles, the same tiles with a flower in each, and the colored strips that they make',
  },
} as const;
export type PreviewName = keyof typeof PREVIEWS;

/** null if its file is missing, because the photos aren't in git. */
export function preview(name: PreviewName): { readonly src: string; readonly alt: string } | null {
  const { src, alt } = PREVIEWS[name];
  return existsSync(`static${src}`) ? { src, alt } : null;
}
