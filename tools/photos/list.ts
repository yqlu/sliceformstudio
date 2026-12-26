import { DESIGNS, type Part, photoPart } from '../../src/site/gallery/designs.ts';

/** Pictures that all get the same sizes. A photo is never made larger than it is. */
export interface PhotoSet {
  /**
   * The folder in public/images, or the sprite sheet with its pictures, whose name is also the first part of their names. Or
   * squares from the middle of photos.
   */
  readonly from:
    | { readonly folder: string }
    | { readonly sheet: string }
    | { readonly squares: readonly Square[] };
  /** px. The larger ones are for screens with small px. */
  readonly widths: readonly number[];
  /** Only these, if the site doesn't show all of them. */
  readonly only?: readonly string[];
}

export interface Square {
  readonly name: string;
  /** The file in public/images. */
  readonly of: string;
  /** Where the photo is in it, in px, if there is more. */
  readonly part?: Part;
}

/** The old ones were cut in the same way, but the sheet has them only 250 px wide. */
const THUMBNAILS: readonly Square[] = DESIGNS.flatMap(({ file, diagrams }) => {
  const name = `gallery-thumbs/${file}`;
  if (diagrams === undefined) return { name, of: `gallery/${file}.jpg` };
  return diagrams === 'lost' ? [] : { name, of: `gallery-diagrams/${file}.jpg`, part: photoPart(diagrams) };
});

export const PHOTO_SETS: readonly PhotoSet[] = [
  { from: { folder: 'gallery' }, widths: [640, 1280, 2240] },
  // In one size, because phones show the photo and the diagrams below each other, each as wide as it can be.
  { from: { folder: 'gallery-diagrams' }, widths: [1474] },
  { from: { squares: THUMBNAILS }, widths: [330, 500] },
  // Its photo is lost.
  { from: { sheet: 'gallery-thumbs' }, widths: [250], only: ['azura'] },
  { from: { folder: 'index' }, widths: [640, 1280], only: ['bg-dark'] },
  { from: { folder: 'index-steps' }, widths: [600], only: ['paper-strips'] },
  { from: { folder: 'tutorial' }, widths: [600], only: ['step10'] },
];

/** What other sites show next to a link to this one. Few of them know WebP. */
export const PREVIEW = { from: 'gallery/royalty.jpg', width: 1200, height: 630 };
