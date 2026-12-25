import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { cropStrands } from '../../src/core/crop/crop.ts';
import { convexHull } from '../../src/core/geometry/hull.ts';
import { type Polygon, polygonEdges } from '../../src/core/geometry/polygon.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import {
  type Affine,
  apply,
  compose,
  identity,
  type Point,
  rotation,
  translation,
} from '../../src/core/geometry/space.ts';
import { distance, midpoint, norm } from '../../src/core/geometry/vector.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import type { TileShape } from '../../src/core/model/tile.ts';
import { type Strand, segmentsOf } from '../../src/core/pattern/strand.ts';
import { expectNear } from '../support/compare.ts';
import {
  chord,
  depthBehind,
  depthInside,
  pathLength,
  placedTiles,
  uncroppedStrands,
} from '../support/crop.ts';
import { corpusText, DESIGNS } from '../support/recordings.ts';
import { openStored } from '../support/trace.ts';

interface Tile {
  readonly name: string;
  readonly shape: TileShape;
  readonly strands: readonly Strand[];
}

/** One of each kind of tile that is on a canvas in the corpus. */
const TILES: readonly Tile[] = DESIGNS.filter((name) => !name.endsWith('_colored')).flatMap((name) => {
  const { design, storedStrands } = openStored(corpusText(name));
  const byDef = new Map(placedTiles(indexDesign(design)).map((placed) => [placed.def.id, placed]));
  return [...byDef.values()].flatMap((placed, i) => {
    const strands = uncroppedStrands(placed, storedStrands);
    return strands.length > 0 ? [{ name: `${name} tile ${i}`, shape: placed.def.shape, strands }] : [];
  });
});

const reach = ({ shape }: Tile): number => Math.max(...shapeVertices(shape).map(norm));

const placement: fc.Arbitrary<Affine<'tile', 'group'>> = fc
  .record({
    angle: fc.integer({ min: -3141, max: 3141 }).map((n) => n / 1000),
    x: fc.integer({ min: -2_000_000, max: 2_000_000 }).map((n) => n / 1001),
    y: fc.integer({ min: -2_000_000, max: 2_000_000 }).map((n) => n / 1001),
  })
  .map(({ angle, x, y }) => compose(translation<'group'>(x, y), rotation<'tile', 'group'>(angle)));

interface Case {
  readonly tile: Tile;
  readonly toGroup: Affine<'tile', 'group'>;
  /** Hull corners in the tile's frame. */
  readonly corners: Polygon<'tile'>;
}
const hullOf = ({ toGroup, corners }: Case): Polygon<'group'> =>
  convexHull(corners.map((corner) => apply(toGroup, corner)));
const cut = (c: Case) => cropStrands(c.tile.strands, c.tile.shape, c.toGroup, hullOf(c));

/** Not a sliver, which is all border. Three points in a row can make one when they are rounded. */
const hasRoom = (hull: Polygon<'tile'>): boolean =>
  hull.length >= 3 &&
  polygonEdges(hull).every((side) => Math.max(...hull.map((corner) => depthBehind(side, corner))) > 5);

// Fractions of whole numbers, because fc.double is fond of numbers like 1e-300, which no design has.
const share = fc.integer({ min: -14_001, max: 14_001 }).map((n) => n / 10_001);
/** A tile and a hull with corners anywhere around it. */
const anywhere: fc.Arbitrary<Case> = fc
  .record({
    tile: fc.constantFrom(...TILES),
    toGroup: placement,
    corners: fc.array(fc.tuple(share, share), { minLength: 3, maxLength: 7 }),
  })
  .map(({ tile, toGroup, corners }) => ({
    tile,
    toGroup,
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
      toGroup: placement,
      corners: fc.array(fc.constantFrom(...features), { minLength: 3, maxLength: 8 }),
    });
  })
  .filter((c) => hullOf(c).length >= 3);

/** The parts of a strand inside the hull, as lines. With a margin, the hull is that much larger. */
function partsInside({ vertices }: Strand, hull: Polygon<'tile'>, margin = 0) {
  const parts: Point<'tile'>[][] = [];
  for (const segment of segmentsOf(vertices)) {
    const inside = chord(hull, segment, margin);
    if (!inside) continue;
    const before = parts.at(-1);
    if (before && distance(defined(before.at(-1), 'end'), inside[0]) < 1e-9) before.push(inside[1]);
    else parts.push([...inside]);
  }
  return parts;
}

/**
 * px. An end or a corner of a strand that is within a pixel in x and y of a cut is taken for the cut, and
 * pieces shorter than that are dropped.
 */
const CLOSE = 1.5;

/** Whether cutting this strand can depend on that. */
const isCloseCall = (strand: Strand, hull: Polygon<'tile'>): boolean =>
  strand.vertices.some((vertex) =>
    polygonEdges(hull).some((side) => distanceToSegment(vertex, side) < CLOSE),
  ) ||
  segmentsOf(strand.vertices).some((segment) => {
    const part = chord(hull, segment);
    return part !== null && distance(...part) < CLOSE;
  });

const total = (lines: readonly (readonly Point<'tile'>[])[]): number =>
  lines.reduce((sum, line) => sum + pathLength(line), 0);

describe('cropping any tile', () => {
  test('there are tiles to try', () => {
    expect(TILES.length).toBeGreaterThan(100);
  });

  test('the hull has all points in it, also if some are in line', async () => {
    await fc.assert(
      fc.property(fc.oneof(anywhere, throughFeatures), (c) => {
        const hull = hullOf(c);
        for (const corner of c.corners) {
          expect(depthInside(hull, apply(c.toGroup, corner)), c.tile.name).toBeGreaterThan(-1e-4);
        }
      }),
      { numRuns: 3000, seed: 7 },
    );
  });

  test('keeps exactly the parts inside the hull, in order and direction', async () => {
    const seen = { compared: 0, cut: 0, inTwo: 0 };
    await fc.assert(
      fc.property(fc.oneof(anywhere, throughFeatures), (c) => {
        const hull = convexHull(c.corners);
        const left = cut(c);
        c.tile.strands.forEach((strand, i) => {
          if (isCloseCall(strand, hull)) return;
          const wanted = partsInside(strand, hull);
          const pieces = left.filter(({ source }) => source === i).map(({ vertices }) => vertices);
          const where = `${c.tile.name} strand ${i}`;
          expect(
            pieces.map((piece) => piece.length),
            where,
          ).toEqual(wanted.map((part) => part.length));
          pieces.flat().forEach((vertex, v) => {
            expectNear(
              distance(vertex, defined(wanted.flat()[v], 'vertex')),
              0,
              1e-6,
              `${where} vertex ${v}`,
            );
          });
          seen.compared++;
          if (pieces.length > 0 && total(pieces) < pathLength(strand.vertices) - 1) seen.cut++;
          if (pieces.length > 1) seen.inTwo++;
        });
      }),
      { numRuns: 1500, seed: 1 },
    );
    expect(seen.compared).toBeGreaterThan(2000);
    expect(seen.cut).toBeGreaterThan(500);
    expect(seen.inTwo).toBeGreaterThan(20);
  });

  test('keeps the length inside the hull, also of strands that start, bend or run on its border', async () => {
    let compared = 0;
    await fc.assert(
      fc.property(throughFeatures, (c) => {
        const hull = convexHull(c.corners);
        const left = cut(c);
        c.tile.strands.forEach((strand, i) => {
          if (!isCloseCall(strand, hull)) return;
          // A strand on the border is inside, and rounding must not matter.
          const [least, most] = [partsInside(strand, hull, -0.02), partsInside(strand, hull, 0.02)];
          const slack = 2 * CLOSE * (strand.vertices.length - 1);
          const pieces = left.filter(({ source }) => source === i).map(({ vertices }) => vertices);
          expect(total(pieces), `${c.tile.name} strand ${i}`).toBeGreaterThanOrEqual(total(least) - slack);
          expect(total(pieces), `${c.tile.name} strand ${i}`).toBeLessThanOrEqual(total(most) + slack);
          compared++;
        });
      }),
      { numRuns: 1500, seed: 3 },
    );
    expect(compared).toBeGreaterThan(2000);
  });

  test('leaves nothing outside the hull', async () => {
    await fc.assert(
      fc.property(fc.oneof(anywhere, throughFeatures), (c) => {
        const hull = convexHull(c.corners);
        for (const { vertices } of cut(c)) {
          for (const vertex of vertices) {
            expect(depthInside(hull, vertex), c.tile.name).toBeGreaterThan(-CLOSE);
          }
        }
      }),
      { numRuns: 1500, seed: 8 },
    );
  });

  test('changes nothing when the hull contains the tile', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...TILES),
        placement,
        fc.integer({ min: 0, max: 7 }),
        (tile, toGroup, turn) => {
          const strandReach = Math.max(...tile.strands.flatMap(({ vertices }) => vertices.map(norm)));
          const size = 1.5 * Math.max(reach(tile), strandReach);
          const corners = box(size).map((corner) => apply(rotation<'tile'>(turn), corner));
          expect(cut({ tile, toGroup, corners })).toBe(tile.strands);
        },
      ),
      { numRuns: 300, seed: 2 },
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
      fc.property(fc.oneof(anywhere, throughFeatures), (c) => {
        const placed = cut(c);
        const unplaced = cut({ ...c, toGroup: identity() });
        expect(placed.map(({ source }) => source)).toEqual(unplaced.map(({ source }) => source));
        placed.forEach((strand, i) => {
          const other = defined(unplaced[i], 'strand');
          expect([strand.start.edge, strand.end.edge]).toEqual([other.start.edge, other.end.edge]);
          expect(strand.vertices).toHaveLength(other.vertices.length);
          strand.vertices.forEach((vertex, v) => {
            const away = distance(vertex, defined(other.vertices[v], 'vertex'));
            expectNear(away, 0, 1e-6, `${c.tile.name} strand ${i} vertex ${v}`);
          });
        });
      }),
      { numRuns: 1500, seed: 6 },
    );
  });
});

const box = (size: number): Polygon<'tile'> => [
  { x: -size, y: -size },
  { x: size, y: -size },
  { x: size, y: size },
  { x: -size, y: size },
];
