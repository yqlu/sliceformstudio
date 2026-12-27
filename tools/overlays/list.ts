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
  /** The color of the lines on the photo, if yellow can't be seen well on the paper. */
  readonly lines?: string;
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
  {
    id: 'royalty_ii',
    design: 'royalty_ii_colored',
    photo: 'gallery/royalty_ii.jpg',
    papers: { '#00BCD4': '#3a86b8', '#009688': '#3f9c52', '#8BC34A': '#7d8040' },
    groundFrom: 0.84,
    ground: '#191817',
    places: [
      [at(637, 263.6), at(1560, 1260)],
      [at(637, 74.6), at(2120, 840)],
      [at(799.2, 356.7), at(1790, 1970)],
      [at(475.5, 356.7), at(760, 1080)],
    ],
  },
  {
    id: 'azura',
    design: 'azura_colored',
    photo: 'gallery/azura.jpg',
    papers: {
      ...{ '#4FC3F7': '#068dd0', '#1976D2': '#2f3b60', '#2196F3': '#146bac' },
      ...{ '#B2EBF2': '#2dacc0', '#BBDEFB': '#6da6c8' },
    },
    groundFrom: 0.83,
    ground: '#1c1c1d',
    places: [
      [at(706, -52.3), at(2720, 880)],
      [at(1121.8, 191.6), at(2720, 2060)],
      [at(1048.8, 543.4), at(1460, 2260)],
      [at(844.2, 659.1), at(830, 1810)],
    ],
  },
  {
    id: 'cathedral',
    design: 'cathedral_colored',
    photo: 'gallery/cathedral.jpg',
    papers: { '#F44336': '#b0232b', '#00BCD4': '#2f8fb8', '#512DA8': '#302760' },
    ground: '#c4bab0',
    places: [
      [at(1324.8, -3), at(2690, 1360)],
      [at(1490.3, 284.6), at(1880, 2130)],
      [at(1324.8, 382), at(1350, 1690)],
      [at(1157.6, 89.9), at(2180, 990)],
    ],
  },
  {
    id: 'sunburst',
    design: 'sunburst_colored',
    photo: 'gallery/sunburst.jpg',
    papers: { '#FF9800': '#d8441a', '#FFEB3B': '#dc9a48', '#FFC107': '#e07420' },
    groundFrom: 0.84,
    ground: '#1d1f26',
    lines: '#3fe0ff',
    places: [
      [at(129.6, -236.7), at(323, 606)],
      [at(502.1, -236.7), at(441, 238)],
      [at(502.1, 135.8), at(869, 295)],
      [at(129.6, 135.8), at(816, 682)],
    ],
  },
];
