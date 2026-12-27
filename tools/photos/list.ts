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
  /** For photos as large as the window. Their files are a third smaller, but take much longer to make. */
  readonly format?: 'avif';
}

export interface Photo {
  readonly name: string;
  /** In public/images. */
  readonly file: string;
  /** The part of the file that is shown, if not all of it. */
  readonly crop?: Part | undefined;
  /** Where the free ground at its right begins, from 0 to 1. It is used to make the photo wider, see continueGround.ts. */
  readonly groundFrom?: number;
}

const gallery = (folder: string): readonly Photo[] =>
  DESIGNS.map(({ id, photo, crop }) => ({ name: `${folder}/${id}`, file: photo, crop }));
const jpg = (name: string): Photo => ({ name, file: `${name}.jpg` });

export const PHOTO_SETS: readonly PhotoSet[] = [
  { photos: gallery('gallery'), widths: [640, 1000, 1500, 2100], maxHeight: 1500 },
  { photos: gallery('gallery-thumbs'), widths: [330, 500], isSquare: true },
  // The home page shows all of them, and the gallery only the parts that the old one had.
  {
    photos: [
      { name: 'index/royalty', file: 'gallery/royalty.jpg' },
      { name: 'index/strata', file: 'gallery/strata.jpg' },
      { name: 'index/cathedral', file: 'gallery/cathedral.jpg' },
      { name: 'index/iridescence', file: 'gallery/iridescence.jpg' },
      { name: 'index/sunflower', file: 'gallery/sunflowerx.jpg' },
    ],
    widths: [800, 1280, 1920, 2880],
    format: 'avif',
  },
  {
    photos: [{ name: 'index/undergrowth', file: 'gallery/undergrowth.png', groundFrom: 0.765 }],
    widths: [1000, 1700, 2400, 3600],
    format: 'avif',
  },
  // For screens that stand upright, without the tweezers at its right.
  {
    photos: [
      {
        name: 'index/nebula',
        file: 'gallery/nebula.jpg',
        crop: { left: 0, top: 0, width: 2880, height: 3024 },
      },
    ],
    widths: [800, 1280, 1920],
    format: 'avif',
  },
  { photos: [jpg('tutorial/step10')], widths: [600] },
];

/** What other sites show next to a link to this one. Few of them know WebP. */
export const PREVIEW = { from: 'gallery/royalty.jpg', width: 1200, height: 630 };
