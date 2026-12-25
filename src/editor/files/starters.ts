export interface Starter {
  readonly name: string;
  /** In static/slfm_files/starter, without the ending. */
  readonly file: string;
}

interface StarterCategory {
  readonly title: string;
  /** What is special about them. */
  readonly text: string;
  readonly starters: readonly Starter[];
}

/** The tilings to start a design with, the easiest ones first. */
export const STARTER_CATEGORIES: readonly StarterCategory[] = [
  {
    title: 'Regular tiles',
    text: 'All sides and angles of a tile are equal. The best place to begin.',
    starters: [
      { name: 'Hexagons', file: 'hexagons' },
      { name: 'Squares', file: 'squares' },
      { name: 'Hexagons, squares and triangles', file: '6434' },
      { name: 'Octagons and squares', file: '848' },
      { name: 'Dodecagons and triangles', file: '31212' },
      { name: 'Dodecagons, hexagons and squares', file: '4612' },
    ],
  },
  {
    title: 'Regular tiles with fillers',
    text: 'Tiles with many sides leave gaps, and filler tiles close them.',
    starters: [
      { name: 'Decagons', file: '10filler' },
      { name: 'Dodecagons', file: '12filler' },
      { name: 'Octagons and dodecagons', file: '812filler' },
      { name: 'Nonagons and dodecagons', file: '912filler' },
      { name: '16-gons and octagons', file: '816filler' },
      { name: '18-gons', file: '18filler' },
    ],
  },
  {
    title: 'Almost regular tiles',
    text: 'These only fit together because some sides or angles are slightly off.',
    starters: [
      { name: 'Pentagons and heptagons', file: '57' },
      { name: 'Altair tiling', file: 'altair' },
    ],
  },
  {
    title: 'Tilings that never repeat',
    text: 'Few shapes, and endless ways to put them together.',
    starters: [
      { name: 'Pentagons and rhombuses', file: 'pentagonrhomb' },
      { name: 'Penrose rhombuses', file: 'penroserhomb' },
      { name: 'Penrose kites and darts', file: 'kitesdarts' },
      { name: 'Sevenfold rhombuses', file: 'heptagonal' },
      { name: 'Girih tiles', file: 'girih' },
    ],
  },
];

/** The design itself, and a picture of it that is made from it when the site is built. */
export const starterUrl = ({ file }: Pick<Starter, 'file'>, ending: 'slfm' | 'svg'): string =>
  `slfm_files/starter/${file}.${ending}`;
