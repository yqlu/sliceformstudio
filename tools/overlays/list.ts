import type { Place } from './homography.ts';

/** A drawing of a design's strips that lies on a photo of the paper, exactly where that is. */
export interface Overlay {
  /** Its name in the gallery. */
  readonly id: string;
  /** In static/slfm_files/gallery. It has to be painted. */
  readonly design: string;
  /** In photos/. */
  readonly photo: string;
  /** For each color of the design, that of its paper in the photo. The strips are drawn in it. */
  readonly papers: Readonly<Record<string, string>>;
  /** Where the free ground at the right of the photo begins, from 0 to 1, if the page should get more of it. */
  readonly groundFrom?: number;
  /** Behind the drawn strips. */
  readonly ground: string;
  /**
   * Four places that are easy to find in both, such as the middles of stars: px in the design, and px in the photo. By eye is
   * enough. If there are none, the script makes pictures to read them from.
   */
  readonly places?: readonly (readonly [design: Place, photo: Place])[];
  /** If the photo shows more than the design has: a square of it that repeats without end. */
  readonly repeats?: { readonly middle: Place; readonly side: number };
}

const at = (x: number, y: number): Place => ({ x, y });

/** The middle of a star in Royalty. The next ones are this far away. */
const [STAR, APART] = [at(315.4, -50.1), 186.602];

export const OVERLAYS: readonly Overlay[] = [
  {
    id: 'royalty',
    design: 'royalty_colored',
    photo: 'gallery/royalty.jpg',
    papers: { '#2196F3': '#d8292f', '#F44336': '#1f57a4', '#FFC107': '#a93a86' },
    ground: '#ffffff',
    places: [
      [STAR, at(1150, 1090)],
      [at(STAR.x, STAR.y + APART), at(3350, 1800)],
      [at(STAR.x + APART, STAR.y), at(2000, 65)],
      [at(STAR.x + APART, STAR.y + APART), at(3720, 470)],
    ],
    repeats: { middle: STAR, side: APART },
  },
  {
    id: 'undergrowth',
    design: 'undergrowth_colored',
    photo: 'gallery/undergrowth.png',
    papers: { '#03A9F4': '#1fa3e0', '#8BC34A': '#4fa463', '#009688': '#2f6b3a' },
    groundFrom: 0.765,
    ground: '#1d2027',
    // The middles of the flower in the middle and of three around it. A sixth of a turn farther, the two greens would be swapped.
    places: [
      [at(743.1, 314.1), at(1740, 1360)],
      [at(624.8, 519), at(1600, 670)],
      [at(979.7, 314.1), at(1050, 1890)],
      [at(624.8, 109.2), at(2570, 1600)],
    ],
  },
];
