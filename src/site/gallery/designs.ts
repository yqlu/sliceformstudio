/** A design of the gallery: a photo of the paper, and most often drawings of its tiles and strips, which are its diagrams. */
export interface Design {
  /**
   * Its address is gallery.html#medallion, and its pictures have this name. If it has diagrams, it is a design for the app too,
   * with this name in static/slfm_files/gallery.
   */
  readonly id: string;
  readonly title: string;
  readonly year: number;
  /** Its tiles. */
  readonly description: string;
  /** What someone sees who sees the photo. */
  readonly shows: string;
  /** The file in photos/. */
  readonly photo: string;
  /** The part of the photo that is shown, if not all of it. */
  readonly crop?: Part;
  readonly diagrams?: false;
}

/** px in a picture. */
export interface Part {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The gallery of the old site had one picture for each design, with the photo at the left and the diagrams at the right. Where
 * the photo by itself isn't much larger or is missing, it is cut out of that one. `end` is where it ends, in px from the left. Its
 * white frame isn't equally wide everywhere.
 */
const inOldPicture = (name: string, end: number): Pick<Design, 'photo' | 'crop'> => ({
  photo: `gallery-diagrams/${name}.jpg`,
  crop: { left: 13, top: 13, width: end - 15, height: 740 },
});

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
        title: 'Medallion',
        year: 2012,
        description: 'Octagons',
        shows: 'Red, yellow, green and blue strips that form stars and rings, seen from the edge',
        photo: 'gallery/medallion.jpg',
        crop: { left: 4, top: 4, width: 1220, height: 949 },
      },
      {
        id: 'wreath',
        title: 'Wreath',
        year: 2016,
        description: 'Decagons',
        shows: 'Two round sliceforms on white paper, a red and green one and behind it a red and blue one',
        photo: 'gallery/wreath.jpg',
        crop: { left: 29, top: 15, width: 2014, height: 1481 },
      },
      {
        id: 'pentille',
        title: 'Pentille',
        year: 2015,
        description: 'Hexagons and triangles',
        shows: 'A flat mesh of thin red and blue strips with six-sided openings, seen from above',
        ...inOldPicture('pentille', 759),
      },
      {
        id: 'garden',
        title: 'Garden',
        year: 2010,
        description: '12-gons and 9-gons',
        shows: 'Green, blue and lilac strips that form large flowers with pointed petals, seen from close by',
        ...inOldPicture('garden', 759),
      },
      {
        id: 'hibiscus',
        title: 'Hibiscus',
        year: 2016,
        description: 'Girih tiles',
        shows: 'A round sliceform of red and purple strips with a wide opening in the middle',
        ...inOldPicture('hibiscus', 825),
      },
    ],
  },
  {
    title: 'Intermediate',
    designs: [
      {
        id: 'constellation_i',
        title: 'Constellation I',
        year: 2013,
        description: '12-gons and 9-gons',
        shows: 'Black, green and pale blue strips that cross to form stars, seen from above',
        ...inOldPicture('constellation', 759),
      },
      {
        id: 'constellation_ii',
        title: 'Constellation II',
        year: 2014,
        description: '12-gons, hexagons and squares',
        shows: 'A round sliceform of dark blue strips with a star in the middle and six around it',
        ...inOldPicture('constellation_ii', 780),
      },
      {
        id: 'foliage',
        title: 'Foliage',
        year: 2015,
        description: 'Hexagons',
        shows: 'A round mesh of thin green and orange strips on a black ground',
        ...inOldPicture('foliage', 760),
      },
      {
        id: 'sunburst',
        title: 'Sunburst',
        year: 2017,
        description: '12-gons and fillers',
        shows: 'Nine rosettes of orange and yellow strips on a black ground, joined to a square',
        ...inOldPicture('sunburst', 771),
      },
      {
        id: 'festival',
        title: 'Festival',
        year: 2010,
        description: '12-gons and octagons',
        shows: 'Red, orange and yellow strips that form large stars, seen from close by',
        photo: 'gallery/festival.png',
        crop: { left: 4, top: 4, width: 956, height: 950 },
      },
      {
        id: 'undergrowth',
        title: 'Undergrowth',
        year: 2015,
        description: '12-gons, hexagons and squares',
        shows:
          'A round sliceform of green strips that bend and blue strips that run straight, on a dark ground',
        photo: 'gallery/undergrowth.png',
        crop: { left: 254, top: 12, width: 3004, height: 2988 },
      },
      {
        id: 'estuary',
        title: 'Estuary',
        year: 2016,
        description: '12-gons, hexagons and squares',
        shows: 'A round sliceform of pale green strips with star-shaped openings, seen from above',
        photo: 'gallery/estuary.jpg',
        crop: { left: 266, top: 12, width: 2820, height: 2792 },
      },
      {
        id: 'royalty',
        title: 'Royalty',
        year: 2016,
        description: '12-gons',
        shows: 'Red, purple and blue strips that form stars, seen from close by',
        photo: 'gallery/royalty.jpg',
        crop: { left: 9, top: 9, width: 3390, height: 2374 },
      },
      {
        id: 'royalty_ii',
        title: 'Royalty II',
        year: 2016,
        description: '12-gons',
        shows: 'Seven rosettes of green and blue strips on a black ground, joined to each other',
        photo: 'gallery/royalty_ii.jpg',
        crop: { left: 74, top: 275, width: 3002, height: 2302 },
      },
      {
        id: 'nebula',
        title: 'Nebula',
        year: 2017,
        description: 'Pentagons and rhombuses',
        shows: 'A small pentagon of red, purple and blue strips next to a pair of tweezers',
        photo: 'gallery/nebula.jpg',
        crop: { left: 45, top: 8, width: 3962, height: 3004 },
      },
      {
        id: 'rampart',
        title: 'Rampart',
        year: 2015,
        description: '12-gons and triangles',
        shows: 'A mesh of red and dark blue strips that is bent to a ring and stands on its edge',
        photo: 'gallery/rampart.png',
        crop: { left: 35, top: 11, width: 817, height: 812 },
      },
    ],
  },
  {
    title: 'Advanced',
    designs: [
      {
        id: 'dendrite',
        title: 'Dendrite',
        year: 2015,
        description: 'Girih tiles',
        shows: 'A sliceform like a snowflake of pale blue and pink strips on a black ground',
        photo: 'gallery/dendrite.png',
        crop: { left: 190, top: 29, width: 2719, height: 2700 },
      },
      {
        id: 'fireworks',
        title: 'Fireworks',
        year: 2016,
        description: '16-gons and octagons',
        shows: 'A square sliceform of red and yellow strips on a black ground between two hands',
        photo: 'gallery/fireworks.jpg',
        crop: { left: 259, top: 201, width: 3237, height: 2485 },
      },
      {
        id: 'fireworks_ii',
        title: 'Fireworks II',
        year: 2016,
        description: '18-gons and 9-gons',
        shows: 'Seven large flowers of orange and pink strips on a black ground, joined to each other',
        photo: 'gallery/fireworks_ii.jpg',
        crop: { left: 11, top: 12, width: 3906, height: 2992 },
      },
      {
        id: 'kaleidoscope',
        title: 'Kaleidoscope',
        year: 2017,
        description: '12-gons, hexagons and squares',
        shows: 'Two hands that hold a round sliceform of dark blue strips with star-shaped openings',
        photo: 'gallery/kaleidoscope.jpg',
        crop: { left: 37, top: 8, width: 3970, height: 3004 },
      },
      {
        id: 'vineyard',
        title: 'Vineyard',
        year: 2015,
        description: '12-gons and 9-gons',
        shows:
          'Many small rosettes of thin white and pale blue strips on a black ground, joined to each other',
        ...inOldPicture('vineyard', 759),
      },
      {
        id: 'azura',
        title: 'Azura',
        year: 2016,
        description: '9-gons and hexagonal fillers',
        shows: 'A sliceform of light and dark blue strips on a black ground, with an edge of round lobes',
        photo: 'gallery/azura.jpg',
        crop: { left: 0, top: 75, width: 3600, height: 2860 },
      },
      {
        id: 'altair',
        title: 'Altair',
        year: 2016,
        description: 'Altair tiles',
        shows: 'A square mesh of thin yellow strips on a black ground',
        photo: 'gallery/altair.jpg',
        crop: { left: 63, top: 12, width: 3290, height: 2951 },
      },
      {
        id: 'girih_i',
        title: 'Girih I',
        year: 2010,
        description: 'Girih tiles',
        shows: 'A round sliceform of orange, red and black strips with star-shaped openings',
        ...inOldPicture('girih_i', 778),
      },
      {
        id: 'girih_ii',
        title: 'Girih II',
        year: 2015,
        description: 'Girih tiles',
        shows: 'A round sliceform of blue and purple strips with star-shaped openings',
        photo: 'gallery/girih_ii.png',
        crop: { left: 169, top: 94, width: 1240, height: 1233 },
      },
      {
        id: 'lucky_7',
        title: 'Lucky 7',
        year: 2016,
        description: '14-gons and heptagons',
        shows: 'A wide band of blue and orange strips on a black ground with a large star in the middle',
        photo: 'gallery/lucky_7.jpg',
        crop: { left: 803, top: 6, width: 2100, height: 1611 },
      },
      {
        id: 'cathedral',
        title: 'Cathedral',
        year: 2017,
        description: '12-gons and fillers',
        shows: 'Two hands that hold a sliceform of rings of red, blue and turquoise strips',
        photo: 'gallery/cathedral.jpg',
        crop: { left: 97, top: 60, width: 3835, height: 2952 },
      },
      {
        id: 'whirlpool',
        title: 'Whirlpool',
        year: 2016,
        description: '16-gons and fillers',
        shows: 'Four large whirls of light and dark blue strips next to each other',
        photo: 'gallery/whirlpool.jpg',
        crop: { left: 68, top: 11, width: 3308, height: 2572 },
      },
      {
        id: 'brimstone',
        title: 'Brimstone',
        year: 2015,
        description: '12-gons and triangles',
        shows: 'Seven rosettes of red and orange strips on dark crumpled paper, joined to each other',
        photo: 'gallery/brimstone.jpg',
        crop: { left: 107, top: 12, width: 2789, height: 2770 },
      },
      {
        id: 'strata',
        title: 'Strata',
        year: 2016,
        description: '12-gons, hexagons and squares',
        shows:
          'Several round sliceforms, from yellow at the top to dark red at the bottom, that hang below each other and are joined at a few points',
        photo: 'gallery/strata.jpg',
        crop: { left: 20, top: 11, width: 3898, height: 2992 },
      },
    ],
  },
  {
    title: 'Designs without diagrams',
    designs: [
      {
        id: 'pleiades',
        title: 'Pleiades',
        year: 2015,
        description: '7-fold rhombuses',
        shows: 'A sliceform like a star with six points, red in the middle and blue and green at the points',
        photo: 'gallery/pleiades.jpg',
        diagrams: false,
      },
      {
        id: 'sunflower',
        title: 'Sunflower',
        year: 2014,
        description: 'Logarithmic spirals',
        shows: 'Orange and dark pink strips that spiral outward from a round opening',
        photo: 'gallery/sunflowerx.jpg',
        diagrams: false,
      },
      {
        id: 'planetarium',
        title: 'Planetarium',
        year: 2014,
        description: '12-gons and 10-gons',
        shows: 'A round hollow form of red and black paper strips',
        photo: 'gallery/planetarium.jpg',
        diagrams: false,
      },
      {
        id: 'iridescence',
        title: 'Iridescence',
        year: 2011,
        description: '10-gons',
        shows: 'A ball of folded paper strips in orange, blue, turquoise and pink, seen from close by',
        photo: 'gallery/iridescence.jpg',
        diagrams: false,
      },
      {
        id: 'torus',
        title: 'Torus',
        year: 2015,
        description: 'Heptagons, hexagons and pentagons',
        shows: 'A ring like a tire of black strips',
        photo: 'gallery/torus.jpg',
        diagrams: false,
      },
    ],
  },
];

export const DESIGNS: readonly Design[] = CATEGORIES.flatMap(({ designs }) => designs);
