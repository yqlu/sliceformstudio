// Designs and motifs whose strips came out wrong at some width.
import { describe, expect, test } from 'vitest';
import { defined, degrees } from '../../src/core/brand.ts';
import { contains, signedArea } from '../../src/core/geometry/polygon.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import { compose, translation } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { Motif } from '../../src/core/model/tile.ts';
import { subtract, widen } from '../../src/core/trace/clipper.ts';
import { outlinesOf } from '../../src/core/trace/gaps.ts';
import { halfWidthFor, outlinePieces, piecesOf, type StripPieces } from '../../src/core/trace/outline.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { mustRun } from '../support/commands.ts';
import { idSource, openExact, openText } from '../support/compare.ts';
import { jumpsOf, lookAt, middleOf, reachOf, steps, thickArea } from '../support/drawnStrips.ts';
import { corpusText, type XY } from '../support/recordings.ts';
import { asOtherNet } from '../support/surfaces.ts';
import { traceAll } from '../support/trace.ts';
import { drawDesign } from '../support/traceDrawing.ts';

type Strands = readonly (readonly XY[])[];

function drawn(pieces: StripPieces) {
  return { pieces, draw: (thickness: number) => outlinePieces(pieces, { thickness }) };
}

const drawGroup = (design: Design) => drawn(piecesOf(design, defined(traceDesign(design)[0], 'group')));

/** Tiles of 100 × 100 px, by their upper left corner. */
function drawTiles(tiles: readonly { readonly at: XY; readonly strands: Strands }[], extension = 0.3) {
  const drawing = drawDesign(
    tiles.map(({ at: [x, y], strands }) => ({
      corners: [
        [x, y],
        [x + 100, y],
        [x + 100, y + 100],
        [x, y + 100],
      ],
      strands,
    })),
  );
  const design = { ...drawing.design, settings: { ...drawing.design.settings, extension } };
  return drawn(piecesOf(design, defined(traceAll(design, drawing.strands)[0], 'group')));
}

const drawTile = (strands: Strands, extension?: number) => drawTiles([{ at: [0, 0], strands }], extension);

/** px² of paper that strips lack or have too much of, against all of them in full width. */
function wrongPaper({ pieces, draw }: ReturnType<typeof drawn>, width: number): number {
  const all = draw(width).flat();
  const full = pieces.sides.flatMap((_, strip) =>
    middleOf(pieces, strip).flatMap((line) => widen([line], halfWidthFor(width))),
  );
  return thickArea(subtract(full, all), 0.05) + thickArea(subtract(all, full), 0.05);
}

const withMotif = (name: string, corners: number, motif: Motif, most = Number.POSITIVE_INFINITY): Design => {
  const design = openExact(name);
  const defs = design.palette.filter(({ shape }) => shapeEdges(shape).length === corners).slice(0, most);
  const motifs = defs.map(({ id }) => ({ def: id, motif }));
  return mustRun(design, { kind: 'setMotifs', motifs }, idSource('new'));
};

test.each([
  ['starter/57', '0,4'],
  ['gallery/fireworks', '31,3'],
])('%s with edges that lie on each other but aren’t joined', (name, edge) => {
  const file = JSON.parse(corpusText(name)) as { polylist: { joinedEdges: (readonly unknown[])[] }[] };
  const [group] = file.polylist;
  const all = defined(group, 'group').joinedEdges;
  const others = all.filter((join) => !join.some((one) => String(one) === edge));
  expect(others.length).toBeLessThan(all.length);
  defined(group, 'group').joinedEdges = others;
  const strips = drawGroup(openText(JSON.stringify(file)).design);
  for (const width of [1, 5, 12]) {
    expect(reachOf(strips.pieces, strips.draw(width), width), `${width} px`).toBeLessThan(6);
    expect(wrongPaper(strips, width), `${width} px`).toBeLessThan(1);
  }
});

test('a bend that lies exactly on another strand is no crossing, and both strips are all there', () => {
  const strips = drawTile([
    [
      [0, 60],
      [100, 15],
    ],
    [
      [50, 0],
      [55, 35.25],
      [70, 0],
    ],
  ]);
  for (const width of [1, 5, 12]) expect(wrongPaper(strips, width), `${width} px`).toBeLessThan(0.1);
});

test.each([
  ['starter/altair', 6, 90, 3],
  ['starter/6434', 6, 90, 3],
  ['starter/4612', 6, 90, 3],
])('%s with the angle of an Extended Rosette at its end is drawn quickly', (name, corners, angle, depth) => {
  const design = withMotif(name, corners, { kind: 'extendedRosette', angle: degrees(angle), depth }, 1);
  const start = performance.now();
  const { pieces, draw } = drawGroup(design);
  expect(reachOf(pieces, draw(5), 5)).toBeLessThan(3);
  // Once, this took more than 10 seconds.
  expect(performance.now() - start).toBeLessThan(3000);
});

test.each<readonly [string, number, Motif]>([
  ['starter/57', 7, { kind: 'extendedRosette', angle: degrees(585 / 7), depth: 2 }],
  ['starter/57', 7, { kind: 'rosette', angle: degrees(0), depth: 3 }],
  ['starter/848', 8, { kind: 'extendedRosette', angle: degrees(22.5), depth: 5 }],
])('%s with strips that are nearly parallel has no spikes', (name, corners, motif) => {
  const { pieces, draw } = drawGroup(withMotif(name, corners, motif));
  for (const width of [5, 15, 25]) expect(reachOf(pieces, draw(width), width)).toBeLessThan(5);
});

describe('nothing changes at once while the width grows', () => {
  test.each<readonly [string, number, Strands]>([
    [
      'where an edge between two bends is used up at a crossing',
      0.3,
      [
        [
          [100, 45],
          [30, 55],
          [10, 90],
          [25, 15],
          [80, 0],
        ],
        [
          [60, 0],
          [30, 60],
          [25, 35],
          [25, 30],
          [0, 45],
        ],
      ],
    ],
    [
      'where a strip meets itself beside a crossing',
      0.3,
      [
        [
          [65, 0],
          [35, 85],
          [35, 75],
          [75, 100],
        ],
        [
          [0, 50],
          [80, 5],
          [70, 40],
          [65, 15],
          [50, 100],
        ],
      ],
    ],
    [
      'where all of what a third strip has covered is in the way',
      0.05,
      [
        [
          [72.77, 0],
          [60.39, 1.67],
          [28.23, 94.93],
          [8.36, 100],
        ],
        [
          [0, 86.68],
          [50.53, 60.72],
          [30.28, 100],
        ],
        [
          [15.08, 0],
          [48.08, 78.13],
          [96.05, 62.68],
          [0, 85.57],
        ],
      ],
    ],
  ])('%s', (_, extension, strands) => {
    expect(jumpsOf(drawTile(strands, extension).draw, steps(1, 30, 0.5))).toEqual([]);
  });

  test.each([
    ['extra/optimize_example', [15.5, 16.1, 16.4, 17]],
    ['gallery/royalty', [24.4, 24.7, 25]],
  ] as const)('in %s', (name, widths) => {
    expect(jumpsOf(drawGroup(openExact(name)).draw, widths)).toEqual([]);
  });
});

test('no paper is missing or too much, whatever strips are in the way', () => {
  for (const name of ['gallery/festival', 'gallery/lucky_7', 'gallery/fireworks']) {
    const strips = drawGroup(openExact(name));
    for (const width of [2, 18, 28])
      expect(wrongPaper(strips, width), `${name}, ${width} px`).toBeLessThan(5);
  }
});

test.each([
  ['under', 'gallery/kaleidoscope', { x: 105.2, y: -215.3 }, 28],
  ['over', 'gallery/foliage', { x: -9.5, y: 58.5 }, 20],
])(
  'a strip that goes %s another one from the open stays out of the closed gap beside it',
  (_, name, at, width) => {
    // Its full width would reach into the gap at an acute angle.
    const { draw, pieces } = drawGroup(openExact(name));
    const around = pieces.gaps.filter((gap) => outlinesOf(gap).some((ring) => contains(ring, at)));
    expect(around).toHaveLength(1);
    expect(around[0]?.wavefront.closesAt()).toBeLessThan(halfWidthFor(width));
    expect(lookAt(draw(width))(at)).toHaveLength(1);
  },
);

test('a strip has its full width up to its end, also right behind a bend', () => {
  const strips = drawTile([
    [
      [65, 0],
      [10, 65],
      [95, 60],
      [95, 45],
      [100, 50],
    ],
  ]);
  for (const width of [5, 12, 20]) expect(wrongPaper(strips, width), `${width} px`).toBeLessThan(0.1);
});

test('where a loop crosses itself in the open, its outline follows the part on top', () => {
  const petal = (tip: number): Strands => [
    [
      [100, 50],
      [tip, 30],
      [tip, 70],
      [100, 50],
    ],
  ];
  const { draw } = drawTiles([
    { at: [0, 0], strands: petal(70) },
    { at: [100, 0], strands: petal(130) },
  ]);
  const lines = draw(5)
    .flat()
    .flatMap((polygon) => polygon.map((from, i) => [from, defined(polygon.at(i - 1), 'corner')] as const));
  // Halfway along both borders of the part that runs to the upper right, over the other one.
  for (const at of [
    { x: 97.65, y: 48.45 },
    { x: 102.35, y: 51.55 },
  ]) {
    expect(Math.min(...lines.map((line) => distanceToSegment(at, line)))).toBeLessThan(0.1);
  }
});

test('where tiles overlap, strips that lie across each other are both there in full', () => {
  // Each tile has four strips around a gap of 40 × 40 px. Those of the second one have no slits for the first one.
  const grid = (x: number, y: number): Strands => [
    ...[30, 70].map((far): readonly XY[] => [
      [x, y + far],
      [x + 100, y + far],
    ]),
    ...[30, 70].map((far): readonly XY[] => [
      [x + far, y],
      [x + far, y + 100],
    ]),
  ];
  const { draw } = drawTiles([
    { at: [0, 0], strands: grid(0, 0) },
    { at: [15, 15], strands: grid(15, 15) },
  ]);
  const visibleAt = lookAt(draw(9));
  // One goes down at x = 70, and one of the other tile goes across at y = 45.
  for (const [x, y] of [
    [67, 42],
    [73, 42],
    [67, 48],
    [73, 48],
  ] as const) {
    expect(visibleAt({ x, y })).toHaveLength(2);
  }
});

test('of two strands on the same line, the last one shows', () => {
  const across = (y: number): readonly XY[] => [
    [0, y],
    [100, y],
  ];
  const down = (x: number): readonly XY[] => [
    [x, 0],
    [x, 100],
  ];
  const { draw } = drawTile([across(30), across(30), across(70), down(30), down(70)]);
  const visibleAt = lookAt(draw(6));
  const seen = [28, 29.5, 30.5, 32].map((y) => visibleAt({ x: 50, y }));
  expect(new Set(seen.map(String)).size).toBe(1);
  expect(seen[0]).toHaveLength(1);
});

test('a strip that crosses nothing but something loose in a closed gap is in one piece there', () => {
  // A closed strip leads around a hole of 100 × 100 px. Another one comes in from the left. It crosses a short one there, which
  // crosses nothing else.
  const { draw, pieces } = drawTiles([
    {
      at: [0, 0],
      strands: [
        [
          [50, 100],
          [50, 50],
          [100, 50],
        ],
      ],
    },
    {
      at: [100, 0],
      strands: [
        [
          [100, 50],
          [200, 50],
        ],
      ],
    },
    {
      at: [200, 0],
      strands: [
        [
          [200, 50],
          [250, 50],
          [250, 100],
        ],
      ],
    },
    {
      at: [200, 100],
      strands: [
        [
          [250, 100],
          [250, 200],
        ],
      ],
    },
    {
      at: [200, 200],
      strands: [
        [
          [250, 200],
          [250, 250],
          [200, 250],
        ],
      ],
    },
    {
      at: [100, 200],
      strands: [
        [
          [200, 250],
          [100, 250],
        ],
      ],
    },
    {
      at: [0, 200],
      strands: [
        [
          [100, 250],
          [50, 250],
          [50, 200],
        ],
      ],
    },
    {
      at: [0, 100],
      strands: [
        [
          [50, 200],
          [50, 100],
        ],
        [
          [0, 150],
          [100, 150],
        ],
        [
          [100, 130],
          [80, 140],
          [80, 160],
          [100, 170],
        ],
      ],
    },
  ]);
  expect(pieces.gaps).toHaveLength(1);
  // It goes under the closed one and over the short one.
  const strips = draw(20);
  const level = strips.findIndex((_, strip) => lookAt(strips)({ x: 10, y: 150 }).includes(strip));
  expect(defined(strips[level], 'strip').map((polygon) => polygon.length)).toEqual([4, 4]);
});

describe('cropped, inferred and linked designs', () => {
  const apart = (name: string) => asOtherNet(openExact(name));
  /** With the other half in another place on the canvas. */
  const moved = (design: Design, toCanvas: Design['groups'][number]['toCanvas']): Design => ({
    ...design,
    groups: design.groups.map((group, g) => (g === 1 ? { ...group, toCanvas } : group)),
  });
  /** px² of each strip. */
  const areasOf = (design: Design, width: number) =>
    drawGroup(design)
      .draw(width)
      .map((outline) => outline.reduce((sum, polygon) => sum + signedArea(polygon), 0));

  test.each<readonly [string, () => Design]>([
    ['old/garden_cropped_v02, cropped', () => openExact('old/garden_cropped_v02')],
    ['old/altair_v02, cropped', () => openExact('old/altair_v02')],
    ['old/5star_infer_v02, inferred', () => openExact('old/5star_infer_v02')],
    ['old/bourgoin31_infer, inferred', () => openExact('old/bourgoin31_infer')],
    ['gallery/lucky_7, linked', () => apart('gallery/lucky_7')],
    ['gallery/rampart, linked', () => openExact('gallery/rampart')],
  ])('%s, have all of their paper, and nothing changes at once', { timeout: 60_000 }, (_, open) => {
    const strips = drawGroup(open());
    expect(strips.pieces.gaps.length).toBeGreaterThan(0);
    for (const width of [12, 18, 26]) expect(wrongPaper(strips, width), `${width} px`).toBeLessThan(5);
    expect(jumpsOf(strips.draw, steps(2, 30, 2))).toEqual([]);
  });

  test('linked where they touch, two halves are drawn like one', () => {
    const whole = openExact('gallery/festival');
    const halves = moved(apart('gallery/festival'), defined(whole.groups[0], 'group').toCanvas);
    for (const width of [6, 17, 28]) {
      const [now, before] = [halves, whole].map((design) => areasOf(design, width).toSorted((a, b) => a - b));
      expect(now).toHaveLength(before?.length ?? 0);
      now?.forEach((area, i) => {
        expect(area, `${width} px`).toBeCloseTo(before?.[i] ?? 0, 0);
      });
    }
  });

  test('linked but apart, a half that lies on the other one changes none of its strips', () => {
    const away = apart('gallery/festival');
    const { toCanvas } = defined(away.groups[0], 'group');
    const onTop = moved(away, compose(translation<'canvas'>(37, 21), toCanvas));
    for (const width of [6, 17, 28]) {
      const before = areasOf(away, width);
      areasOf(onTop, width).forEach((area, strip) => {
        expect(area, `strip ${strip}, ${width} px`).toBeCloseTo(before[strip] ?? 0, 0);
      });
    }
  });
});
