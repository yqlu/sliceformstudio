import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { type CropRegion, cropStrands } from '../../src/core/crop/crop.ts';
import { convexHull } from '../../src/core/crop/hull.ts';
import { canvasToTile } from '../../src/core/crop/toTile.ts';
import type { Polygon } from '../../src/core/geometry/polygon.ts';
import {
  type Affine,
  apply,
  compose,
  identity,
  invert,
  type Point,
  rotation,
  translation,
} from '../../src/core/geometry/space.ts';
import { distance, midpoint, norm } from '../../src/core/geometry/vector.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import type { TileShape } from '../../src/core/model/tile.ts';
import { type Strand, segmentsOf } from '../../src/core/pattern/strand.ts';
import { expectNear, openCorpus } from '../support/compare.ts';
import {
  chord,
  depthBehind,
  depthInside,
  pathLength,
  placedTiles,
  solidSides,
  uncroppedStrands,
} from '../support/crop.ts';
import { DESIGNS } from '../support/recordings.ts';

interface Tile {
  readonly name: string;
  readonly shape: TileShape;
  readonly strands: readonly Strand[];
}

/** One of each kind of tile that is on a canvas in the corpus. */
const TILES: readonly Tile[] = DESIGNS.filter((name) => !name.endsWith('_colored')).flatMap((name) => {
  const { design, storedStrands } = openCorpus(name);
  const byDef = new Map(placedTiles(indexDesign(design)).map((placed) => [placed.def.id, placed]));
  return [...byDef.values()].flatMap((placed, i) => {
    const strands = uncroppedStrands(placed, storedStrands);
    return strands.length > 0 ? [{ name: `${name} tile ${i}`, shape: placed.def.shape, strands }] : [];
  });
});

const reach = ({ shape }: Tile): number => Math.max(...shapeVertices(shape).map(norm));

const placement: fc.Arbitrary<Affine<'tile', 'canvas'>> = fc
  .record({
    angle: fc.integer({ min: -3141, max: 3141 }).map((n) => n / 1000),
    x: fc.integer({ min: -2_000_000, max: 2_000_000 }).map((n) => n / 1001),
    y: fc.integer({ min: -2_000_000, max: 2_000_000 }).map((n) => n / 1001),
  })
  .map(({ angle, x, y }) => compose(translation<'canvas'>(x, y), rotation<'tile', 'canvas'>(angle)));

interface Case {
  readonly tile: Tile;
  readonly toCanvas: Affine<'tile', 'canvas'>;
  /** Hull corners in the tile's frame. */
  readonly corners: Polygon<'tile'>;
}
const regionOf = ({ toCanvas, corners }: Case): CropRegion => ({
  hull: convexHull(corners.map((corner) => apply(toCanvas, corner))),
});
const cut = (c: Case) => cropStrands(c.tile.strands, c.tile.shape, c.toCanvas, regionOf(c));

/** Not a sliver, which is all border. Three points in a row can make one when they are rounded. */
const hasRoom = (hull: Polygon<'tile'>): boolean =>
  hull.length >= 3 &&
  solidSides(hull).every((side) => Math.max(...hull.map((corner) => depthBehind(side, corner))) > 5);

// Fractions of whole numbers, because fc.double is fond of numbers like 1e-300, which no design has.
const share = fc.integer({ min: -14_001, max: 14_001 }).map((n) => n / 10_001);
/** A tile and a hull with corners anywhere around it. */
const anywhere: fc.Arbitrary<Case> = fc
  .record({
    tile: fc.constantFrom(...TILES),
    toCanvas: placement,
    corners: fc.array(fc.tuple(share, share), { minLength: 3, maxLength: 7 }),
  })
  .map(({ tile, toCanvas, corners }) => ({
    tile,
    toCanvas,
    corners: corners.map(([x, y]) => ({ x: x * reach(tile), y: y * reach(tile) })),
  }))
  .filter((c) => hasRoom(convexHull(c.corners)));

/** The hull goes through places where strands start, bend or run along, as it does when crop points are picked. */
const throughFeatures: fc.Arbitrary<Case> = fc
  .constantFrom(...TILES)
  .chain((tile) => {
    const edges = shapeEdges(tile.shape);
    const features: readonly Point<'tile'>[] = [
      ...edges.map(([from]) => from),
      ...edges.map(midpoint),
      { x: 0, y: 0 },
      ...tile.strands.flatMap(({ vertices }) => vertices),
    ];
    return fc.record({
      tile: fc.constant(tile),
      toCanvas: placement,
      corners: fc.array(fc.constantFrom(...features), { minLength: 3, maxLength: 8 }),
    });
  })
  .filter((c) => regionOf(c).hull.length >= 3);

const longestSide = (hull: Polygon<'tile'>): number =>
  Math.max(...solidSides(hull).map(([a, b]) => distance(a, b)));

/**
 * How far cutting may miss the border, in px. A cut can be up to 1% of a side beyond the end of that side, and
 * the end or a corner of a strand is taken for the cut if it is within a pixel in x and y.
 */
const slack = (hull: Polygon<'tile'>): number => 1.5 + 0.01 * longestSide(hull);

/** Whether the outcome hangs on those tolerances: the strand bends near the border or passes near a corner of it. */
function isCloseCall(strand: Strand, hull: Polygon<'tile'>): boolean {
  const margin = slack(hull);
  return segmentsOf(strand.vertices).some((segment) => {
    const near = margin + 0.01 * distance(...segment);
    return (
      segment.some((p) => solidSides(hull).some((side) => distanceTo(side, p) < near)) ||
      hull.some((corner) => distanceTo(segment, corner) < near)
    );
  });
}

function distanceTo([from, to]: readonly [Point<'tile'>, Point<'tile'>], p: Point<'tile'>): number {
  const length = distance(from, to);
  const t = ((p.x - from.x) * (to.x - from.x) + (p.y - from.y) * (to.y - from.y)) / length ** 2;
  const nearest = Math.min(1, Math.max(0, t));
  return distance(p, { x: from.x + nearest * (to.x - from.x), y: from.y + nearest * (to.y - from.y) });
}

/** The length inside the hull. A segment with both ends and its middle outside doesn't count: see cutStrand. */
function lengthInside(strand: Strand, hull: Polygon<'tile'>): number {
  return segmentsOf(strand.vertices).reduce((sum, segment) => {
    const inside = chord(hull, segment);
    const isLost = [...segment, midpoint(segment)].every((p) => depthInside(hull, p) < 0);
    return sum + (inside && !isLost ? distance(...inside) : 0);
  }, 0);
}

const lengthLeft = (left: readonly Strand[], source: number): number =>
  left
    .filter((strand) => strand.source === source)
    .reduce((sum, { vertices }) => sum + pathLength(vertices), 0);

describe('cropping any tile', () => {
  test('there are tiles to try', () => {
    expect(TILES.length).toBeGreaterThan(100);
  });

  test('leaves nothing outside the hull', async () => {
    await fc.assert(
      fc.property(fc.oneof(anywhere, throughFeatures), (c) => {
        const hull = convexHull(c.corners);
        fc.pre(hasRoom(hull));
        for (const { vertices } of cut(c)) {
          for (const vertex of vertices) {
            if (!(depthInside(hull, vertex) >= -slack(hull))) {
              expect.fail(
                `${c.tile.name}: ${JSON.stringify(vertex)} is ${depthInside(hull, vertex)} px inside`,
              );
            }
          }
        }
      }),
      { numRuns: 1500, seed: 1 },
    );
  });

  test('changes nothing when the hull contains the tile', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...TILES),
        placement,
        fc.integer({ min: 0, max: 7 }),
        (tile, toCanvas, turn) => {
          const strandReach = Math.max(...tile.strands.flatMap(({ vertices }) => vertices.map(norm)));
          const size = 1.5 * Math.max(reach(tile), strandReach);
          const corners = box(size).map((corner) => apply(rotation<'tile'>(turn), corner));
          expect(cut({ tile, toCanvas, corners })).toBe(tile.strands);
        },
      ),
      { numRuns: 300, seed: 2 },
    );
  });

  test('keeps the length inside the hull, except where the legacy app loses pieces', async () => {
    let compared = 0;
    let shortened = 0;
    await fc.assert(
      fc.property(anywhere, (c) => {
        const hull = convexHull(c.corners);
        const left = cut(c);
        c.tile.strands.forEach((strand, i) => {
          if (isCloseCall(strand, hull)) return;
          const wanted = lengthInside(strand, hull);
          expectNear(lengthLeft(left, i), wanted, 1e-6, `${c.tile.name} strand ${i}`);
          compared++;
          if (wanted > 0 && wanted < pathLength(strand.vertices) - 1) shortened++;
        });
      }),
      { numRuns: 1500, seed: 3 },
    );
    expect(compared).toBeGreaterThan(2000);
    expect(shortened).toBeGreaterThan(500);
  });

  test('never adds length', async () => {
    await fc.assert(
      fc.property(fc.oneof(anywhere, throughFeatures), (c) => {
        const hull = convexHull(c.corners);
        const margin = slack(hull);
        const left = cut(c);
        c.tile.strands.forEach((strand, i) => {
          const pieces = left.filter(({ source }) => source === i).length;
          const nearlyInside = segmentsOf(strand.vertices).reduce((sum, segment) => {
            const part = chord(hull, segment, margin);
            return sum + (part ? distance(...part) : 0);
          }, 0);
          // Both ends of a piece can be up to the margin away from the strand.
          const most = nearlyInside + 2 * pieces * margin;
          expect(lengthLeft(left, i)).toBeLessThanOrEqual(most);
        });
      }),
      { numRuns: 800, seed: 4 },
    );
  });

  test('keeps the order of the strands and their ends on tile edges', async () => {
    await fc.assert(
      fc.property(fc.oneof(anywhere, throughFeatures), (c) => {
        const left = cut(c);
        left.forEach((strand, i) => {
          expect(strand.source).toBeGreaterThanOrEqual(left[i - 1]?.source ?? 0);
          const whole = defined(c.tile.strands[strand.source], 'uncropped strand');
          for (const end of ['start', 'end'] as const) {
            // Cutting close to the first corner turns the strand a little.
            const { angle: _, ...same } = whole[end];
            if (strand[end].edge !== null) expect(strand[end]).toMatchObject(same);
          }
          for (const { other } of strand.crossings) expect(left[other]).toBeDefined();
        });
      }),
      { numRuns: 800, seed: 5 },
    );
  });

  test('does not depend on where the tile is', async () => {
    await fc.assert(
      fc.property(anywhere, (c) => {
        const hull = convexHull(c.corners);
        const clear = ({ source }: Strand) => !isCloseCall(defined(c.tile.strands[source], 'strand'), hull);
        const placed = cut(c).filter(clear);
        const unplaced = cut({ ...c, toCanvas: identity() }).filter(clear);
        expect(placed.map(({ source }) => source)).toEqual(unplaced.map(({ source }) => source));
        placed.forEach(({ vertices }, i) => {
          vertices.forEach((vertex, v) => {
            const other = defined(unplaced[i]?.vertices[v], 'vertex');
            expectNear(distance(vertex, other), 0, 1e-6, `${c.tile.name} strand ${i} vertex ${v}`);
          });
        });
      }),
      { numRuns: 500, seed: 6 },
    );
  });

  test('inverts a placement', async () => {
    await fc.assert(
      fc.property(placement, (toCanvas) => {
        const mine = canvasToTile(toCanvas);
        const other = invert(toCanvas);
        for (const key of ['a', 'b', 'c', 'd', 'e', 'f'] as const)
          expectNear(mine[key], other[key], 1e-9, key);
      }),
      { seed: 7 },
    );
  });
});

const box = (size: number): Polygon<'tile'> => [
  { x: -size, y: -size },
  { x: size, y: -size },
  { x: size, y: size },
  { x: -size, y: size },
];
