import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, groupId, tileDefId, tileId } from '../../src/core/brand.ts';
import { cropPointPosition, cropRegion, cropSpots, cropStrands } from '../../src/core/crop/crop.ts';
import { convexHull } from '../../src/core/crop/hull.ts';
import { type Affine, compose, identity, rotation, translation } from '../../src/core/geometry/space.ts';
import { samePlace } from '../../src/core/geometry/vector.ts';
import { type CropPoint, type Design, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import type { TileShape } from '../../src/core/model/tile.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import type { Strand } from '../../src/core/pattern/strand.ts';
import { openCorpus } from '../support/compare.ts';
import { expectCut, pathLength, placedTiles, toCropPoint, uncroppedStrands } from '../support/crop.ts';
import {
  DESIGNS,
  type RecordedCrop,
  type RecordedTrace,
  recordedDesign,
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
  cropStrands(uncropped, SQUARE, identity(), { hull: convexHull(corners.map(([x, y]) => ({ x, y }))) });
const box = (left: number, top: number, right: number, bottom: number): readonly XY[] => [
  [left, top],
  [right, top],
  [right, bottom],
  [left, bottom],
];
const path = (strand: Strand | undefined) => defined(strand, 'strand').vertices.map(({ x, y }) => [x, y]);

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

  test('a strand that runs along the crop line does not fail', () => {
    for (const nudge of [-1e-14, 0, 1e-14]) {
      for (const [left, right] of [
        [-60, 60],
        [-50, 50],
        [-30, 30],
      ] as const) {
        const cut = crop(strands(across), [left, 0], [right, nudge], [right, 60], [left, 60]);
        expect(cut.length).toBeLessThanOrEqual(1);
      }
    }
  });
});

/** The comment on cutStrand explains these. No bundled design has one, so a fix would only have to change these tests. */
describe('pieces that get lost, as in the legacy app', () => {
  test('a segment that is only inside away from its middle', () => {
    expect(crop(strands(across), ...box(-40, -10, -10, 10))).toEqual([]);
    expect(crop(strands(across), ...box(-40, -10, 10, 10))).toHaveLength(1);
  });

  test('a segment that begins on a crop line and leaves again, if rounding puts its start inside', () => {
    expect(crop(strands(down), ...box(-60, -50, 60, 20))).toEqual([]);
    expect(crop(strands(down), ...box(-60, -50 + 1e-9, 60, 20))).toHaveLength(1);
    // With a corner on the way it stays.
    expect(crop(strands(strandSpec(TOP, BOTTOM, [[5, 0]])), ...box(-60, -50, 60, 20))).toHaveLength(1);
  });

  test('a segment that comes in through a corner of the region leaves a piece of length 0', () => {
    const [piece, ...others] = crop(strands(across), [-20, 0], [40, -40], [40, 40]);
    expect(others).toEqual([]);
    expect(pathLength(defined(piece, 'piece').vertices)).toBeLessThan(1e-9);
    expect(piece?.start.edge).toBeNull();
    expect(piece?.end.edge).toBeNull();
  });
});

/**
 * Strands that start or bend exactly on a crop line, where the last bit of the arithmetic decides. No recording
 * has a crop like this. The strands left were worked out by running the legacy app's cropModel.js by itself.
 */
describe('decides like the legacy app when rounding does', () => {
  const vertexOf = (tile: number, index: number) => ({ kind: 'vertex' as const, group: 0, tile, index });
  const midpointOf = (tile: number, index: number) => ({
    kind: 'edgeMidpoint' as const,
    group: 0,
    tile,
    index,
  });
  const centerOf = (tile: number) => ({ kind: 'center' as const, group: 0, tile });

  test.each([
    {
      name: 'starter/hexagons',
      tile: 2,
      points: [midpointOf(2, 2), midpointOf(3, 0), vertexOf(0, 1)],
      left: [0, 1, 2, 5],
    },
    { name: 'starter/hexagons', tile: 3, points: [vertexOf(4, 1), vertexOf(3, 3), vertexOf(3, 2)], left: [] },
    {
      name: 'starter/848',
      tile: 5,
      points: [midpointOf(5, 2), midpointOf(5, 4), midpointOf(2, 2)],
      left: [2],
    },
    {
      name: 'starter/848',
      tile: 9,
      points: [midpointOf(9, 7), midpointOf(9, 1), midpointOf(8, 0)],
      left: [0, 6, 7],
    },
    {
      name: 'starter/31212',
      tile: 10,
      points: [midpointOf(10, 8), vertexOf(4, 8), midpointOf(10, 9)],
      left: [8, 9, 11],
    },
    {
      name: 'starter/10filler',
      tile: 9,
      points: [vertexOf(9, 6), midpointOf(2, 5), midpointOf(9, 6)],
      left: [5, 6, 6, 7],
    },
    {
      name: 'starter/squares',
      tile: 2,
      points: [midpointOf(1, 3), midpointOf(9, 2), vertexOf(5, 0)],
      left: [0],
    },
    { name: 'starter/squares', tile: 7, points: [midpointOf(4, 2), midpointOf(3, 2), centerOf(7)], left: [] },
  ])('$name tile $tile', ({ name, tile, points, left }) => {
    const { design, storedStrands } = openCorpus(name);
    const index = indexDesign(
      withPoints(
        design,
        points.map((point) => toCropPoint(indexDesign(design), point)),
      ),
    );
    const placed = defined(placedTiles(index)[tile], 'tile');
    const region = defined(cropRegion(index), 'region');
    const uncropped = uncroppedStrands(placed, storedStrands);
    const cut = cropStrands(uncropped, placed.def.shape, index.toCanvas(placed), region);
    expect(cut.map(({ source }) => source)).toEqual(left);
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
  const group = { kind: 'measured' as const, id: groupId('row'), toCanvas, tiles };
  return { ...EMPTY_DESIGN, palette: [def], groups: [{ ...group, planarJoins: [], nonPlanarJoins: [] }] };
}

const withPoints = (design: Design, points: readonly CropPoint[], enabled = true): Design => ({
  ...design,
  crop: { enabled, points },
});
const center = (tile: number): CropPoint => ({ kind: 'center', tile: tileId(`tile${tile}`) });
const vertex = (tile: number, v: number): CropPoint => ({
  kind: 'vertex',
  tile: tileId(`tile${tile}`),
  vertex: v,
});
const edgeMidpoint = (tile: number, edge: number): CropPoint => ({
  kind: 'edgeMidpoint',
  edge: { tile: tileId(`tile${tile}`), edge: edgeIndex(edge, 4) },
});

describe('the crop region', () => {
  const row = rowOfSquares(3, translation(1000, 500));
  const regionOf = (design: Design) => cropRegion(indexDesign(design));

  test('has its corners at the crop points', () => {
    expect(regionOf(withPoints(row, [center(2), vertex(0, 3), edgeMidpoint(1, TOP)]))).toEqual({
      hull: [
        { x: 950, y: 550 },
        { x: 1200, y: 500 },
        { x: 1100, y: 450 },
      ],
    });
  });

  test('needs cropping on and three points that span an area', () => {
    const spanning = [center(0), vertex(0, 0), vertex(1, 1)];
    expect(regionOf(withPoints(row, spanning))?.hull).toHaveLength(3);
    expect(regionOf(withPoints(row, spanning, false))).toBeNull();
    expect(regionOf(row)).toBeNull();
    expect(regionOf(withPoints(row, spanning.slice(0, 2)))).toBeNull();
    // vertex 1 of a tile is vertex 0 of the next
    expect(regionOf(withPoints(row, [vertex(0, 1), vertex(1, 0), center(2)]))).toBeNull();
    expect(regionOf(withPoints(row, [center(0), center(1), center(2)]))).toBeNull();
  });

  test('points on one line make no region, even if rounding puts them next to it', () => {
    for (let angle = 0; angle < 3; angle += 0.1) {
      const design = rowOfSquares(3, compose(translation<'canvas'>(1000, 500), rotation(angle)));
      expect(regionOf(withPoints(design, [center(0), center(1), center(2)]))).toBeNull();
      expect(
        regionOf(withPoints(design, [vertex(0, 0), center(2), center(0), center(1)]))?.hull,
      ).toHaveLength(3);
    }
  });

  test('nor if a file has them up to 0.0002 px off', () => {
    const { design } = openCorpus('old/octamania');
    // The corners of a square and the middles of its sides, in turn.
    const at = design.crop.points.map((point) => cropPointPosition(indexDesign(design), point));
    const around = convexHull(at).map((corner) => defined(design.crop.points[at.indexOf(corner)], 'point'));
    expect(around).toHaveLength(8);
    const regions = around.map((_, i) =>
      regionOf(withPoints(design, [...around, ...around].slice(i, i + 3))),
    );
    expect(regions.map((region) => region?.hull.length ?? 0).sort()).toEqual([0, 0, 0, 0, 3, 3, 3, 3]);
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
});

describe('places to pick crop points', () => {
  test('are in order of kind, with shared corners and midpoints listed once', () => {
    const spots = cropSpots(indexDesign(rowOfSquares(2, identity())));
    expect(spots.map(({ at }) => [at.x, at.y])).toEqual([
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
    expect(spots[1]?.points).toEqual([vertex(0, 1), vertex(1, 0)]);
    expect(spots[7]?.points).toEqual([edgeMidpoint(0, RIGHT), edgeMidpoint(1, LEFT)]);
  });

  test('include every point of every design once, and never two in the same place', () => {
    for (const name of DESIGNS) {
      const { design } = openCorpus(name);
      const index = indexDesign(design);
      const spots = cropSpots(index);
      const points = spots.flatMap((spot) => spot.points);
      const corners = design.groups.flatMap((group) =>
        index
          .tiles(group.id)
          .map(({ def }) => (def.shape.kind === 'measured' ? def.shape.vertices.length : 0)),
      );
      const wanted = corners.reduce((sum, n) => sum + 2 * n + 1, 0);
      expect(new Set(points.map((point) => JSON.stringify(point))).size, name).toBe(wanted);
      expect(points, name).toHaveLength(wanted);
      for (const { at, points } of spots) {
        expect(points.every((point) => samePlace(cropPointPosition(index, point), at))).toBe(true);
      }
      const byX = [...spots].sort((a, b) => a.at.x - b.at.x);
      byX.forEach((spot, i) => {
        for (let j = i + 1; (byX[j]?.at.x ?? Infinity) < spot.at.x + 1; j++) {
          expect(samePlace(spot.at, defined(byX[j], 'spot').at), name).toBe(false);
        }
      });
      expect(validateDesign(withPoints(design, points)), name).toEqual([]);
      for (const point of recordedDesign(name).crop.points) {
        const wantedPoint = toCropPoint(index, point);
        expect(points).toContainEqual(wantedPoint);
      }
    }
  });

  test('one point from each place crops like the legacy Select All, which takes them all', () => {
    const clicks = recordedScenario<{
      oneGroup: {
        design: string;
        runs: { steps: { action: { do: string }; crop: RecordedCrop; traced?: RecordedTrace }[] }[];
      };
    }>('crop-clicks').oneGroup;
    const steps = defined(clicks.runs[1], 'run').steps;
    const all = steps.findIndex(({ action }) => action.do === 'selectAll');
    const { design, storedStrands } = openCorpus(clicks.design);
    const spots = cropSpots(indexDesign(design));
    expect(spots).toHaveLength(61);
    expect(spots.flatMap(({ points }) => points)).toHaveLength(
      defined(steps[all], 'step').crop.points.length,
    );

    const cropped = withPoints(
      design,
      spots.map(({ points }) => points[0]),
    );
    const region = defined(cropRegion(indexDesign(cropped)), 'region');
    const traced = defined(steps[all + 1], 'trace');
    const cut = defined(traced.traced?.cut, 'recorded strands');
    expectCut(cropped, storedStrands, region, cut, traced.crop.hull);
  });
});
