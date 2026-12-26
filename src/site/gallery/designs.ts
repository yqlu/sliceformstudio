/** A design of the gallery, which is a photo and most often also a drawing of its tiles and one of its strips. */
export interface Design {
  /** Its address is gallery.html#medallion. If it has diagrams, it is a design for the app too, and this is its name there. */
  readonly id: string;
  /** The name of its pictures. */
  readonly file: string;
  readonly title: string;
  readonly year: number;
  /** Its tiles. */
  readonly description: string;
  /** What someone sees who sees the photo. */
  readonly shows: string;
  /**
   * The photo and its diagrams are one picture. This is where the photo ends, in px from the left. The picture of one design
   * is lost, and drawings from the app take its place.
   */
  readonly diagrams?: number | 'lost';
}

/** px in a picture. */
export interface Part {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The part with the photo in a picture with diagrams. It has a white frame, which isn't equally wide everywhere. */
export const photoPart = (end: number): Part => ({ left: 13, top: 13, width: end - 15, height: 740 });

interface Category {
  readonly title: string;
  readonly designs: readonly Design[];
}

export const CATEGORIES: readonly Category[] = [
  {
    title: 'Beginner',
    designs: [
      {
        id: 'medallion',
        file: 'medallion',
        title: 'Medallion',
        year: 2012,
        description: 'Octagons',
        shows: 'Red, yellow, green and blue strips that form stars and rings, seen from the edge',
        diagrams: 966,
      },
      {
        id: 'wreath',
        file: 'wreath',
        title: 'Wreath',
        year: 2016,
        description: 'Decagons',
        shows: 'Two round sliceforms on white paper, a red and green one and behind it a red and blue one',
        diagrams: 1021,
      },
      {
        id: 'pentille',
        file: 'pentille',
        title: 'Pentille',
        year: 2015,
        description: 'Hexagons and triangles',
        shows: 'A flat mesh of thin red and blue strips with six-sided openings, seen from above',
        diagrams: 759,
      },
      {
        id: 'garden',
        file: 'garden',
        title: 'Garden',
        year: 2010,
        description: '12-gons and 9-gons',
        shows: 'Green, blue and lilac strips that form large flowers with pointed petals, seen from close by',
        diagrams: 759,
      },
      {
        id: 'hibiscus',
        file: 'hibiscus',
        title: 'Hibiscus',
        year: 2016,
        description: 'Girih tiles',
        shows: 'A round sliceform of red and purple strips with a wide opening in the middle',
        diagrams: 825,
      },
    ],
  },
  {
    title: 'Intermediate',
    designs: [
      {
        id: 'constellation_i',
        file: 'constellation',
        title: 'Constellation I',
        year: 2013,
        description: '12-gons and 9-gons',
        shows: 'Black, green and pale blue strips that cross to form stars, seen from above',
        diagrams: 759,
      },
      {
        id: 'constellation_ii',
        file: 'constellation_ii',
        title: 'Constellation II',
        year: 2014,
        description: '12-gons, hexagons and squares',
        shows: 'A round sliceform of dark blue strips with a star in the middle and six around it',
        diagrams: 780,
      },
      {
        id: 'foliage',
        file: 'foliage',
        title: 'Foliage',
        year: 2015,
        description: 'Hexagons',
        shows: 'A round mesh of thin green and orange strips on a black ground',
        diagrams: 760,
      },
      {
        id: 'sunburst',
        file: 'sunburst',
        title: 'Sunburst',
        year: 2017,
        description: '12-gons and fillers',
        shows: 'Nine rosettes of orange and yellow strips on a black ground, joined to a square',
        diagrams: 771,
      },
      {
        id: 'festival',
        file: 'festival',
        title: 'Festival',
        year: 2010,
        description: '12-gons and octagons',
        shows: 'Red, orange and yellow strips that form large stars, seen from close by',
        diagrams: 760,
      },
      {
        id: 'undergrowth',
        file: 'undergrowth',
        title: 'Undergrowth',
        year: 2015,
        description: '12-gons, hexagons and squares',
        shows:
          'A round sliceform of green strips that bend and blue strips that run straight, on a dark ground',
        diagrams: 759,
      },
      {
        id: 'estuary',
        file: 'estuary',
        title: 'Estuary',
        year: 2016,
        description: '12-gons, hexagons and squares',
        shows: 'A round sliceform of pale green strips with star-shaped openings, seen from above',
        diagrams: 762,
      },
      {
        id: 'royalty',
        file: 'royalty',
        title: 'Royalty',
        year: 2016,
        description: '12-gons',
        shows: 'Red, purple and blue strips that form stars, seen from close by',
        diagrams: 1072,
      },
      {
        id: 'royalty_ii',
        file: 'royalty_ii',
        title: 'Royalty II',
        year: 2016,
        description: '12-gons',
        shows: 'Seven rosettes of green and blue strips on a black ground, joined to each other',
        diagrams: 980,
      },
      {
        id: 'nebula',
        file: 'nebula',
        title: 'Nebula',
        year: 2017,
        description: 'Pentagons and rhombi',
        shows: 'A small pentagon of red, purple and blue strips next to a pair of tweezers',
        diagrams: 991,
      },
      {
        id: 'rampart',
        file: 'rampart',
        title: 'Rampart',
        year: 2015,
        description: '12-gons and triangles',
        shows: 'A mesh of red and dark blue strips that is bent to a ring and stands on its edge',
        diagrams: 759,
      },
    ],
  },
  {
    title: 'Advanced',
    designs: [
      {
        id: 'dendrite',
        file: 'dendrite',
        title: 'Dendrite',
        year: 2015,
        description: 'Girih tiles',
        shows: 'A sliceform like a snowflake of pale blue and pink strips on a black ground',
        diagrams: 760,
      },
      {
        id: 'fireworks',
        file: 'fireworks',
        title: 'Fireworks',
        year: 2016,
        description: '16-gons and octagons',
        shows: 'A square sliceform of red and yellow strips on a black ground between two hands',
        diagrams: 979,
      },
      {
        id: 'fireworks_ii',
        file: 'fireworks_ii',
        title: 'Fireworks II',
        year: 2016,
        description: '18-gons and 9-gons',
        shows: 'Seven large flowers of orange and pink strips on a black ground, joined to each other',
        diagrams: 981,
      },
      {
        id: 'kaleidoscope',
        file: 'kaleidoscope',
        title: 'Kaleidoscope',
        year: 2017,
        description: '12-gons, hexagons and squares',
        shows: 'Two hands that hold a round sliceform of dark blue strips with star-shaped openings',
        diagrams: 993,
      },
      {
        id: 'vineyard',
        file: 'vineyard',
        title: 'Vineyard',
        year: 2015,
        description: '12-gons and 9-gons',
        shows:
          'Many small rosettes of thin white and pale blue strips on a black ground, joined to each other',
        diagrams: 759,
      },
      {
        id: 'azura',
        file: 'azura',
        title: 'Azura',
        year: 2016,
        description: '9-gons and hexagonal fillers',
        shows: 'A sliceform of light and dark blue strips on a black ground, with an edge of round lobes',
        diagrams: 'lost',
      },
      {
        id: 'altair',
        file: 'altair',
        title: 'Altair',
        year: 2016,
        description: 'Altair tiles',
        shows: 'A square mesh of thin yellow strips on a black ground',
        diagrams: 840,
      },
      {
        id: 'girih_i',
        file: 'girih_i',
        title: 'Girih I',
        year: 2010,
        description: 'Girih tiles',
        shows: 'A round sliceform of orange, red and black strips with star-shaped openings',
        diagrams: 778,
      },
      {
        id: 'girih_ii',
        file: 'girih2',
        title: 'Girih II',
        year: 2015,
        description: 'Girih tiles',
        shows: 'A round sliceform of blue and purple strips with star-shaped openings',
        diagrams: 759,
      },
      {
        id: 'lucky_7',
        file: 'lucky_7',
        title: 'Lucky 7',
        year: 2016,
        description: '14-gons and heptagons',
        shows: 'A wide band of blue and orange strips on a black ground with a large star in the middle',
        diagrams: 980,
      },
      {
        id: 'cathedral',
        file: 'cathedral',
        title: 'Cathedral',
        year: 2017,
        description: '12-gons and fillers',
        shows: 'Two hands that hold a sliceform of rings of red, blue and turquoise strips',
        diagrams: 976,
      },
      {
        id: 'whirlpool',
        file: 'whirlpool',
        title: 'Whirlpool',
        year: 2016,
        description: '16-gons and fillers',
        shows: 'Four large whirls of light and dark blue strips next to each other',
        diagrams: 966,
      },
      {
        id: 'brimstone',
        file: 'brimstone',
        title: 'Brimstone',
        year: 2015,
        description: '12-gons and triangles',
        shows: 'Seven rosettes of red and orange strips on dark crumpled paper, joined to each other',
        diagrams: 760,
      },
      {
        id: 'strata',
        file: 'strata',
        title: 'Strata',
        year: 2016,
        description: '12-gons, hexagons and squares',
        shows:
          'Several round sliceforms, from yellow at the top to dark red at the bottom, that hang below each other and are joined at a few points',
        diagrams: 979,
      },
    ],
  },
  {
    title: 'Designs without diagrams',
    designs: [
      {
        id: 'pleiades',
        file: 'pleiades',
        title: 'Pleiades',
        year: 2015,
        description: '7-fold rhombi',
        shows: 'A sliceform like a star with six points, red in the middle and blue and green at the points',
      },
      {
        id: 'sunflower',
        file: 'sunflowerx',
        title: 'Sunflower',
        year: 2014,
        description: 'Logarithmic spirals',
        shows: 'Orange and dark pink strips that spiral outward from a round opening',
      },
      {
        id: 'planetarium',
        file: 'planetarium',
        title: 'Planetarium',
        year: 2014,
        description: '12-gons and 10-gons',
        shows: 'A round hollow form of red and black paper strips',
      },
      {
        id: 'iridescence',
        file: 'iridescence',
        title: 'Iridescence',
        year: 2011,
        description: '10-gons',
        shows: 'A ball of folded paper strips in orange, blue, turquoise and pink, seen from close by',
      },
      {
        id: 'torus',
        file: 'torus',
        title: 'Torus',
        year: 2015,
        description: 'Heptagons, hexagons and pentagons',
        shows: 'A ring like a tire of black strips',
      },
    ],
  },
];

export const DESIGNS: readonly Design[] = CATEGORIES.flatMap(({ designs }) => designs);
