import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, groupId, tileDefId, tileId } from '../../src/core/brand.ts';
import { cropStrands } from '../../src/core/crop/crop.ts';
import { type CropSpot, cropSpots } from '../../src/core/crop/cropSpots.ts';
import { convexHull, isConvex, polygonAround } from '../../src/core/geometry/hull.ts';
import { round6 } from '../../src/core/geometry/numeric.ts';
import {
  type Affine,
  apply,
  compose,
  identity,
  type Point,
  rotation,
  translation,
} from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import { type Design, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import type { TileShape } from '../../src/core/model/tile.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import type { Strand } from '../../src/core/pattern/strand.ts';
import { mustRun } from '../support/commands.ts';
import { idSource, openCorpus } from '../support/compare.ts';
import { expectCut } from '../support/crop.ts';
import { cropped, type SpotRef } from '../support/crops.ts';
import {
  corpusText,
  DESIGNS,
  type RecordedCrop,
  type RecordedTrace,
  recordedScenario,
} from '../support/recordings.ts';

type XY = readonly [number, number];

/** 100 px wide. Edge 0 is the top one, 1 right, 2 bottom, 3 left. */
const SQUARE: TileShape = {
  kind: 'measured',
  vertices: [
    { x: -50, y: -50 },
    { x: 50, y: -50 },
    { x: 50, y: 50 },
    { x: -50, y: 50 },
  ],
};
const [TOP, RIGHT, BOTTOM, LEFT] = [0, 1, 2, 3];

/** A strand between the middles of two edges. */
const strandSpec = (from: number, to: number, corners: readonly XY[] = []) => ({
  start: { edge: edgeIndex(from, 4), proportion: 0.5 },
  end: { edge: edgeIndex(to, 4), proportion: 0.5 },
  path: { kind: 'absolute' as const, points: corners.map(([x, y]) => ({ x, y })) },
});
const strands = (...specs: readonly ReturnType<typeof strandSpec>[]) => placeStrands(SQUARE, specs);

/** Crops the square to the hull of some points, given in the square's own frame. */
const crop = (uncropped: readonly Strand[], ...corners: readonly XY[]): readonly Strand[] =>
  cropStrands(uncropped, SQUARE, identity(), convexHull(corners.map(([x, y]) => ({ x, y }))));
const box = (left: number, top: number, right: number, bottom: number): readonly XY[] => [
  [left, top],
  [right, top],
  [right, bottom],
  [left, bottom],
];
const path = (strand: Strand | undefined) =>
  defined(strand, 'strand').vertices.map(({ x, y }) => [round6(x), round6(y)]);

const down = strandSpec(TOP, BOTTOM);
const across = strandSpec(LEFT, RIGHT);

describe('cropping one tile', () => {
  test('returns the same list when the tile is inside', () => {
    const uncropped = strands(down, across);
    expect(crop(uncropped, ...box(-60, -60, 60, 60))).toBe(uncropped);
  });

  test('leaves nothing when the tile is outside', () => {
    expect(crop(strands(down, across), ...box(60, -60, 200, 60))).toEqual([]);
  });

  test('cuts a strand at the border and keeps its crossings inside', () => {
    const [cut, whole] = crop(strands(down, across), ...box(-60, -60, 60, 20));
    expect(path(cut)).toEqual([
      [0, -50],
      [0, 20],
    ]);
    expect(cut?.start).toMatchObject({ edge: TOP, crosses: false });
    expect(cut?.end).toMatchObject({ edge: null, proportion: 0.5, crosses: false });
    expect(cut?.crossings).toMatchObject([{ point: { x: 0, y: 0 }, other: 1 }]);
    expect(whole?.crossings).toMatchObject([{ point: { x: 0, y: 0 }, other: 0 }]);
  });

  test('cuts a strand in two that both know where they come from', () => {
    const cut = crop(strands(across, strandSpec(LEFT, RIGHT, [[0, 40]]), down), ...box(-60, -60, 60, 20));
    expect(cut.map(({ source }) => source)).toEqual([0, 1, 1, 2]);
    expect(path(cut[1])).toEqual([
      [-50, 0],
      [-25, 20],
    ]);
    expect(path(cut[2])).toEqual([
      [25, 20],
      [50, 0],
    ]);
    // `other` counts the pieces, not the uncropped strands.
    expect(cut[0]?.crossings.map(({ other }) => other)).toEqual([3]);
    expect(cut[3]?.crossings.map(({ other }) => other)).toEqual([0]);
  });

  test('an end keeps crossing when its neighbour is cropped away', () => {
    const uncropped = strands(strandSpec(TOP, LEFT, [[-20, -20]]), strandSpec(TOP, RIGHT, [[20, -20]]));
    expect(uncropped.map(({ start }) => start.crosses)).toEqual([true, true]);
    const cut = crop(uncropped, ...box(-60, -60, 0, 60));
    expect(cut.map(({ source, start, end }) => [source, start.edge, start.crosses, end.crosses])).toEqual([
      [0, TOP, true, false],
    ]);
  });

  test('if both ends are on one edge, each keeps what is true for itself', () => {
    const petal = {
      start: { edge: edgeIndex(TOP, 4), proportion: 0.7 },
      end: { edge: edgeIndex(TOP, 4), proportion: 0.3 },
      path: { kind: 'absolute' as const, points: [{ x: 0, y: 30 }] },
    };
    const other = { ...strandSpec(TOP, BOTTOM), start: petal.start };
    const uncropped = placeStrands(SQUARE, [petal, other]);
    const [cut] = crop(uncropped, ...box(-60, -60, 60, 45));
    expect([cut?.start, cut?.end].map((end) => [end?.edge, end?.crosses])).toEqual([
      [TOP, true],
      [TOP, false],
    ]);
  });

  test('an end keeps crossing when a cut near the first corner turns the strand', () => {
    const uncropped = strands(strandSpec(TOP, LEFT, [[-5, -42]]), strandSpec(TOP, RIGHT, [[5, -42]]));
    const [cut] = crop(uncropped, ...box(-5.8, -60, 60, 60));
    expect(path(cut)).toHaveLength(2);
    // More than the 0.01 that angles may differ to count as the same.
    expect(Math.abs((cut?.start.angle ?? 0) - (uncropped[0]?.start.angle ?? 0))).toBeGreaterThan(0.01);
    expect(cut?.start.crosses).toBe(true);
  });

  test('strands that meet on the crop line cross there', () => {
    const crossing = crop(strands(down, across), [-60, -60], [60, -60], [60, 60]);
    expect(crossing.map(({ start, end }) => [start.edge, start.crosses, end.edge, end.crosses])).toEqual([
      [TOP, false, null, true],
      [null, true, RIGHT, false],
    ]);
    expect(crossing.flatMap(({ crossings }) => crossings)).toEqual([]);
  });

  test('a strand keeps its own end when the crop line is within a pixel of it', () => {
    const [near, ...others] = crop(strands(down), ...box(-60, -60, 60, 49.5));
    expect(others).toEqual([]);
    expect(near?.end).toMatchObject({ edge: BOTTOM, point: { x: 0, y: 50 } });
    expect(crop(strands(down), ...box(-60, -60, 60, 48.5))[0]?.end.edge).toBeNull();
    expect(crop(strands(down), ...box(-60, -49.5, 60, 60))[0]?.start.edge).toBe(TOP);
    expect(crop(strands(down), ...box(-60, -49.5, 60, 49.5))[0]).toMatchObject({
      start: { edge: TOP },
      end: { edge: BOTTOM },
    });
  });

  test('a corner within a pixel of the crop line becomes the end', () => {
    const bent = strands(strandSpec(LEFT, BOTTOM, [[0, 20]]));
    expect(path(crop(bent, ...box(-60, -60, 60, 20.4))[0])).toEqual([
      [-50, 0],
      [0, 20.4],
    ]);
    expect(path(crop(bent, ...box(-60, 19.8, 60, 60))[0])).toHaveLength(2);
  });

  test('a strand that is inside for less than a pixel is dropped', () => {
    expect(crop(strands(down), ...box(-60, -60, 60, -49.5))).toEqual([]);
    expect(crop(strands(down), ...box(-60, 49.5, 60, 60))).toEqual([]);
  });

  test('a strand that runs along the crop line stays, whatever rounding makes of it', () => {
    for (const nudge of [-1e-13, 0, 1e-13]) {
      const along = (left: number, right: number) =>
        crop(strands(across), [left, 0], [right, nudge], [right, 60], [left, 60]).map(path);
      expect(along(-60, 60)).toEqual([
        [
          [-50, 0],
          [50, 0],
        ],
      ]);
      const [[start, end] = []] = along(-30, 30);
      expect(start?.[0]).toBeCloseTo(-30);
      expect(end?.[0]).toBeCloseTo(30);
    }
  });
});

describe('pieces that the legacy app lost', () => {
  const corner: readonly XY[] = [
    [-20, 0],
    [40, -40],
    [40, 40],
  ];
  test.each<{ about: string; strand: ReturnType<typeof strandSpec>; hull: readonly XY[]; left: XY[][] }>([
    {
      about: 'a segment that is only inside away from its middle',
      strand: across,
      hull: box(-40, -10, -10, 10),
      left: [
        [
          [-40, 0],
          [-10, 0],
        ],
      ],
    },
    {
      about: 'a segment that begins on one crop line and leaves through another',
      strand: down,
      hull: box(-60, -50, 60, 20),
      left: [
        [
          [0, -50],
          [0, 20],
        ],
      ],
    },
    {
      about: 'a segment that begins on a crop line, after a bend',
      strand: strandSpec(LEFT, RIGHT, [[0, -30]]),
      hull: box(-60, -30, 10, 60),
      left: [
        [
          [-50, 0],
          [0, -30],
          [10, -24],
        ],
      ],
    },
    {
      about: 'a segment that comes in through a corner of the region and leaves again',
      strand: across,
      hull: corner,
      left: [
        [
          [-20, 0],
          [40, 0],
        ],
      ],
    },
  ])('$about', ({ strand, hull, left }) => {
    const pieces = crop(strands(strand), ...hull);
    expect(pieces.map(path)).toEqual(left);
    expect(pieces.every(({ source }) => source === 0)).toBe(true);
  });

  test('a strand that only touches the region still leaves nothing', () => {
    // At a bend, at a corner of the region, and at its own start.
    expect(crop(strands(strandSpec(LEFT, RIGHT, [[0, -30]])), ...box(-20, -60, 20, -30))).toEqual([]);
    expect(crop(strands(across), [0, 0], [-20, 40], [20, 40])).toEqual([]);
    expect(crop(strands(across), ...box(-60, -60, -50, 60))).toEqual([]);
  });

  test('a strand that touches the border from inside is not cut there', () => {
    const bent = strands(strandSpec(LEFT, RIGHT, [[0, -30]]));
    for (const nudge of [-1e-4, 0, 1e-4]) {
      const [piece, ...others] = crop(bent, ...box(-40, -30 + nudge, 60, 60));
      expect(others).toEqual([]);
      expect(path(piece)).toEqual([
        [-40, -6],
        [0, -30],
        [50, 0],
      ]);
    }
  });

  test('strands that enter through the same corner of the region cross there', () => {
    // Either of two crop lines can cut them, so they have to agree on one.
    const uncropped = strands(
      strandSpec(TOP, RIGHT, [
        [-20, -25],
        [0, 5],
      ]),
      strandSpec(LEFT, RIGHT, [
        [-25, -20],
        [5, 0],
      ]),
    );
    for (let angle = 0; angle < 6; angle += 0.1) {
      const toGroup = rotation<'tile', 'group'>(angle);
      const hull = convexHull(box(-10, -10, 60, 60).map(([x, y]) => apply(toGroup, { x, y })));
      const cut = cropStrands(uncropped, SQUARE, toGroup, hull);
      expect(cut.map(({ start }) => [start.edge, start.crosses])).toEqual([
        [null, true],
        [null, true],
      ]);
    }
  });
});

/** Square tiles side by side, 100 px apart. */
function rowOfSquares(count: number, toCanvas: Affine<'group', 'canvas'>): Design {
  const def = { id: tileDefId('square'), shape: SQUARE, motif: { kind: 'none' } as const };
  const tiles = Array.from({ length: count }, (_, i) => ({
    id: tileId(`tile${i}`),
    def: def.id,
    toGroup: translation<'tile', 'group'>(100 * i, 0),
  }));
  const group = { kind: 'measured' as const, id: groupId('row'), toCanvas, crop: null, tiles };
  return { ...EMPTY_DESIGN, palette: [def], groups: [{ ...group, joins: [] }] };
}

const center = (tile: number): SpotRef => ({ kind: 'center', tile: tileId(`tile${tile}`) });
const vertex = (tile: number, v: number): SpotRef => ({
  kind: 'vertex',
  tile: tileId(`tile${tile}`),
  vertex: v,
});
const edgeMidpoint = (tile: number, edge: number): SpotRef => ({
  kind: 'edgeMidpoint',
  edge: { tile: tileId(`tile${tile}`), edge: edgeIndex(edge, 4) },
});

describe('the polygon of a crop', () => {
  const row = rowOfSquares(3, translation(1000, 500));

  test('has its corners at the spots, in the coordinates of the group', () => {
    const design = cropped(row, [center(2), vertex(0, 3), edgeMidpoint(1, TOP)]);
    expect(design.groups[0]?.crop).toEqual({
      corners: [
        { x: -50, y: 50 },
        { x: 200, y: 0 },
        { x: 100, y: -50 },
      ],
      isOn: true,
    });
  });

  test('needs three spots that span an area', () => {
    const spanning = [center(0), vertex(0, 0), vertex(1, 1)];
    const cropOf = (spots: readonly SpotRef[]) => cropped(row, spots).groups[0]?.crop;
    expect(cropOf(spanning)?.corners).toHaveLength(3);
    expect(cropOf([])).toBeNull();
    expect(cropOf(spanning.slice(0, 2))).toBeNull();
    // vertex 1 of a tile is vertex 0 of the next
    expect(cropOf([vertex(0, 1), vertex(1, 0), center(2)])).toBeNull();
    expect(cropOf([center(0), center(1), center(2)])).toBeNull();
  });

  test('is none for spots on one line, even if rounding puts them next to it', () => {
    for (let angle = 0; angle < 3; angle += 0.1) {
      const design = rowOfSquares(3, compose(translation<'canvas'>(1000, 500), rotation(angle)));
      expect(cropped(design, [center(0), center(1), center(2)]).groups[0]?.crop).toBeNull();
    }
  });

  test('nor if a file has them up to 0.0002 px off', () => {
    // The corners of a square and the middles of its sides, in turn.
    const { vertices } = JSON.parse(corpusText('old/octamania')).cropData as { vertices: Point<'canvas'>[] };
    const around = convexHull(vertices);
    expect(around).toHaveLength(8);
    const polygons = around.map((_, i) => polygonAround([...around, ...around].slice(i, i + 3)));
    expect(polygons.map((polygon) => polygon?.length ?? 0).sort()).toEqual([0, 0, 0, 0, 3, 3, 3, 3]);
  });

  test('stays as it is if it is convex, with any corner first', () => {
    const corners = convexHull(box(0, 0, 10, 10).map(([x, y]) => ({ x, y })));
    for (let i = 0; i < 4; i++) {
      const turned = [...corners.slice(i), ...corners.slice(0, i)];
      expect(isConvex(turned)).toBe(true);
      expect(polygonAround(turned)).toBe(turned);
    }
    // The other way round, with a corner twice, or with one on a side.
    for (const not of [
      corners.toReversed(),
      [...corners, ...corners.slice(0, 1)],
      [...corners, { x: 5, y: 0 }],
    ]) {
      expect(isConvex(not)).toBe(false);
      expect(polygonAround(not)).toEqual(corners);
    }
  });

  test('the hull keeps corners only', () => {
    const points = [...box(0, 0, 10, 10), [5, 5], [5, 0], [0, 0], [10, 5]].map(([x = 0, y = 0]) => ({
      x,
      y,
    }));
    expect(convexHull(points)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 0 },
    ]);
    const alongSides = [...points, { x: 5, y: -1e-9 }, { x: 10 + 1e-9, y: 5 }, { x: 10, y: 10 - 1e-9 }];
    expect(convexHull(alongSides)).toHaveLength(4);
    expect(convexHull([])).toEqual([]);
  });

  test('the end of a side stays, however many points there are along it', () => {
    // The first five are on a line up to rounding. The legacy app left out the one at its end, which here takes
    // a quarter of the region away.
    const line: readonly XY[] = [
      [1000, 500],
      [1048.4220657931573, 487.5379157311808],
      [1096.8441315863145, 475.0758314623617],
      [1145.2661973794718, 462.6137471935425],
      [1193.688263172629, 450.1516629247234],
    ];
    const points = [...line, [987.5379157311809, 451.57793420684277] as const].map(([x, y]) => ({ x, y }));
    const hull = convexHull(points);
    expect(hull).toHaveLength(3);
    expect(hull).toEqual(expect.arrayContaining([points[0], points[4], points[5]]));
  });
});

describe('places to pick as corners of a crop', () => {
  const at = (spots: readonly CropSpot[]) => spots.map((spot) => [spot.at.x, spot.at.y]);

  test('are in order of kind, with shared corners and midpoints listed once', () => {
    const spots = cropSpots(indexDesign(rowOfSquares(2, translation(1000, 500))), groupId('row'));
    expect(at(spots)).toEqual([
      ...[...box(-50, -50, 50, 50), [150, -50], [150, 50]],
      ...[
        [0, -50],
        [50, 0],
        [0, 50],
        [-50, 0],
        [100, -50],
        [150, 0],
        [100, 50],
      ],
      ...[
        [0, 0],
        [100, 0],
      ],
    ]);
    expect(spots.map(({ kind }) => kind)).toEqual([
      ...Array(6).fill('vertex'),
      ...Array(7).fill('edgeMidpoint'),
      ...Array(2).fill('center'),
    ]);
  });

  test('say which of them are corners now, also of a crop that is off', () => {
    const corners = [vertex(0, 0), edgeMidpoint(1, RIGHT), center(0)];
    for (const isOn of [true, false]) {
      const design = cropped(rowOfSquares(2, translation(1000, 500)), corners, isOn);
      const spots = cropSpots(indexDesign(design), groupId('row'));
      expect(at(spots.filter(({ isCorner }) => isCorner))).toEqual([
        [-50, -50],
        [150, 0],
        [0, 0],
      ]);
    }
  });

  test('are never two in the same place, in any design', () => {
    for (const name of DESIGNS) {
      const { design } = openCorpus(name);
      const index = indexDesign(design);
      for (const group of design.groups) {
        const spots = cropSpots(index, group.id);
        const byX = [...spots].sort((a, b) => a.at.x - b.at.x);
        byX.forEach((spot, i) => {
          for (let j = i + 1; (byX[j]?.at.x ?? Infinity) < spot.at.x + 1; j++) {
            expect(distance(spot.at, defined(byX[j], 'spot').at), name).toBeGreaterThanOrEqual(1);
          }
        });
        // Every vertex of every tile is one of them.
        for (const { def, toGroup } of index.tiles(group.id)) {
          for (const corner of shapeVertices(def.shape).map((v) => apply(toGroup, v))) {
            expect(
              spots.some((spot) => distance(spot.at, corner) < 1),
              name,
            ).toBe(true);
          }
        }
      }
    }
  });

  test('all of them together crop like the legacy Select All', () => {
    const clicks = recordedScenario<{
      oneGroup: {
        design: string;
        runs: { steps: { action: { do: string }; crop: RecordedCrop; traced?: RecordedTrace }[] }[];
      };
    }>('crop-clicks').oneGroup;
    const steps = defined(clicks.runs[1], 'run').steps;
    const all = steps.findIndex(({ action }) => action.do === 'selectAll');
    const { design, storedStrands } = openCorpus(clicks.design);
    const [group] = design.groups;
    const { id } = defined(group, 'group');
    const spots = cropSpots(indexDesign(design), id);
    expect(spots).toHaveLength(61);

    const crop = { corners: spots.map((spot) => spot.at), isOn: true };
    const whole = mustRun(design, { kind: 'setCrop', group: id, crop }, idSource('new'));
    const traced = defined(steps[all + 1], 'trace');
    const cut = defined(traced.traced?.cut, 'recorded strands');
    expect(expectCut(whole, storedStrands, cut, traced.crop.hull).found).toEqual([]);
  });
});
