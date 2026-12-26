import { DESIGNS, type Part } from '../../src/site/gallery/designs.ts';

/** Photos that all get the same sizes. None is ever made larger than it is. */
export interface PhotoSet {
  readonly photos: readonly Photo[];
  /** px. The larger ones are for screens with small px. */
  readonly widths: readonly number[];
  /** px. No photo gets higher than this. */
  readonly maxHeight?: number;
  /** Only squares from the middle. */
  readonly isSquare?: true;
}

export interface Photo {
  readonly name: string;
  /** In public/images. */
  readonly file: string;
  /** The part of the file that is shown, if not all of it. */
  readonly crop?: Part | undefined;
}

const gallery = (folder: string): readonly Photo[] =>
  DESIGNS.map(({ id, photo, crop }) => ({ name: `${folder}/${id}`, file: photo, crop }));
const jpg = (name: string): Photo => ({ name, file: `${name}.jpg` });

export const PHOTO_SETS: readonly PhotoSet[] = [
  { photos: gallery('gallery'), widths: [640, 1000, 1500, 2100], maxHeight: 1500 },
  { photos: gallery('gallery-thumbs'), widths: [330, 500], isSquare: true },
  { photos: [jpg('index/bg-dark')], widths: [640, 1280] },
  // The home page shows all of it, and the gallery only the part that the old one had.
  { photos: [{ name: 'index/strata', file: 'gallery/strata.jpg' }], widths: [640, 1280, 2240] },
  { photos: [jpg('index-steps/paper-strips'), jpg('tutorial/step10')], widths: [600] },
];

/** What other sites show next to a link to this one. Few of them know WebP. */
export const PREVIEW = { from: 'gallery/royalty.jpg', width: 1200, height: 630 };
