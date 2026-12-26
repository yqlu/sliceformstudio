/** The other pages of the site. */
export const HOME = 'index.html';
export const PAGES = [
  { name: 'Gallery', href: 'gallery.html' },
  { name: 'Tutorial', href: 'tutorial.html' },
  { name: 'Docs', href: 'docs.html' },
] as const;

/** It has nothing to do with the open design, and few people need it. */
export const TYPED_STRIPS = { name: 'Strips from typed lengths', href: 'strips.html' } as const;
