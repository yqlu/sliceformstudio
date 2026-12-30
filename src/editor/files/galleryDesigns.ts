import { type Mode, nameIn } from '../drawing/colorModes.ts';

/** A piece of the gallery that has a design. */
export interface GalleryDesign {
  /** As in src/site/gallery/designs.ts, which has more about it. A test fails if the two lists differ. */
  readonly id: string;
  readonly title: string;
  /** Its strips have no colors. */
  readonly isPainted?: false;
}

interface GalleryCategory {
  readonly title: string;
  readonly designs: readonly GalleryDesign[];
}

/** The ids of those that people see first, in this order. All others are behind a button. */
const FEATURED = ['fireworks', 'nebula', 'undergrowth', 'cathedral'];

export const GALLERY_CATEGORIES: readonly GalleryCategory[] = [
  {
    title: 'Beginner',
    designs: [
      { id: 'medallion', title: 'Medallion', isPainted: false },
      { id: 'wreath', title: 'Wreath' },
      { id: 'pentille', title: 'Pentille' },
      { id: 'garden', title: 'Garden' },
      { id: 'hibiscus', title: 'Hibiscus' },
    ],
  },
  {
    title: 'Intermediate',
    designs: [
      { id: 'constellation_i', title: 'Constellation I' },
      { id: 'constellation_ii', title: 'Constellation II' },
      { id: 'foliage', title: 'Foliage' },
      { id: 'sunburst', title: 'Sunburst' },
      { id: 'festival', title: 'Festival' },
      { id: 'undergrowth', title: 'Undergrowth' },
      { id: 'estuary', title: 'Estuary' },
      { id: 'royalty', title: 'Royalty' },
      { id: 'royalty_ii', title: 'Royalty II' },
      { id: 'nebula', title: 'Nebula' },
      { id: 'rampart', title: 'Rampart' },
    ],
  },
  {
    title: 'Advanced',
    designs: [
      { id: 'dendrite', title: 'Dendrite' },
      { id: 'fireworks', title: 'Fireworks' },
      { id: 'fireworks_ii', title: 'Fireworks II' },
      { id: 'kaleidoscope', title: 'Kaleidoscope' },
      { id: 'vineyard', title: 'Vineyard' },
      { id: 'azura', title: 'Azura' },
      { id: 'altair', title: 'Altair' },
      { id: 'girih_i', title: 'Girih I' },
      { id: 'girih_ii', title: 'Girih II' },
      { id: 'lucky_7', title: 'Lucky 7' },
      { id: 'cathedral', title: 'Cathedral' },
      { id: 'whirlpool', title: 'Whirlpool' },
      { id: 'brimstone', title: 'Brimstone' },
      { id: 'strata', title: 'Strata' },
    ],
  },
];

export const GALLERY_DESIGNS: readonly GalleryDesign[] = GALLERY_CATEGORIES.flatMap(({ designs }) => designs);

export const FEATURED_DESIGNS: readonly GalleryDesign[] = FEATURED.flatMap((id) =>
  GALLERY_DESIGNS.filter((design) => design.id === id),
);

const PAINTED = '_colored';

/** In static/slfm_files/gallery, without the ending. If there is one with colors, it is that. */
export const galleryFile = ({ id, isPainted }: GalleryDesign): string =>
  isPainted === false ? id : `${id}${PAINTED}`;

/** What the gallery calls the design in a file, with or without colors. Not all files there are in the gallery. */
export function galleryTitle(file: string): string | undefined {
  const id = file.endsWith(PAINTED) ? file.slice(0, -PAINTED.length) : file;
  return GALLERY_DESIGNS.find((design) => design.id === id)?.title;
}

/** Of a picture of its strips that is made from the design when the site is built. */
export const galleryPictureUrl = ({ id }: GalleryDesign, mode: Mode): string =>
  `slfm_files/gallery/${id}-${nameIn(mode, 'strips')}.svg`;
