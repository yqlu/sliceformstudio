/** Pictures that all get the same sizes. A photo is never made larger than it is. */
export interface PhotoSet {
  /** The folder in public/images, or the sprite sheet with its pictures. Its name is also the first part of their names. */
  readonly from: { readonly folder: string } | { readonly sheet: string };
  /** px. The larger ones are for screens with small px. */
  readonly widths: readonly number[];
  /** Only these, if the site doesn't show all of them. */
  readonly only?: readonly string[];
}

export const PHOTO_SETS: readonly PhotoSet[] = [
  { from: { folder: 'gallery' }, widths: [640, 1280, 2240] },
  { from: { folder: 'gallery-diagrams' }, widths: [720, 1474] },
  // The originals are lost. Only the sheet has them, 250 px wide.
  { from: { sheet: 'gallery-thumbs' }, widths: [250] },
  { from: { folder: 'index' }, widths: [640, 1280], only: ['bg-dark'] },
  { from: { folder: 'index-steps' }, widths: [600], only: ['paper-strips'] },
  { from: { folder: 'tutorial' }, widths: [600], only: ['step10'] },
];

/** What other sites show next to a link to this one. Few of them know WebP. */
export const PREVIEW = { from: 'gallery/royalty.jpg', width: 1200, height: 630 };
