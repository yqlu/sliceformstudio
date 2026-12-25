import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, type EdgeIndex } from '../../src/core/brand.ts';
import { cropRegion } from '../../src/core/crop/crop.ts';
import { compose, rotation, translation } from '../../src/core/geometry/space.ts';
import type { CropPoint, Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { edgeEnds, type StrandEnd } from '../../src/core/pattern/strand.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import type { Strip, TracedGroup } from '../../src/core/trace/strip.ts';
import { totalLength } from '../../src/core/trace/stripTotals.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { expectLengths } from '../support/compare.ts';
import { corpusText, DESIGNS, type XY } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';
import { type DrawnTile, drawDesign } from '../support/traceDrawing.ts';

/** A place on the border of a unit square: the side, and how far along it. */
type Place = readonly [side: number, along: number];

/** Few positions, so that strands often meet at an edge, or miss each other. */
const place = fc.tuple(fc.nat(3), fc.constantFrom(0.2, 0.35, 0.5, 0.65, 0.8));
const strand = fc
  .record({
    start: place,
    end: place,
    corner: fc.option(fc.tuple(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 9 }))),
  })
  // The motifs in use don't make strands that return to the edge they started from.
  .filter(({ start, end }) => start[0] !== end[0]);
/** These return to their edge. Files can contain them. */
const loop = fc
  .record({
    side: fc.nat(3),
    from: fc.constantFrom(0.2, 0.35),
    to: fc.constantFrom(0.65, 0.8),
    corner: fc.tuple(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 9 })),
  })
  .map(({ side, from, to, corner }) => ({
    start: [side, from] as const,
    end: [side, to] as const,
    corner,
  }));

const SIZE = 50;
function drawSquare(
  left: number,
  top: number,
  strands: readonly { start: Place; end: Place; corner: XY | null }[],
): DrawnTile {
  const at = ([side, along]: Place): XY => {
    const near = along * SIZE;
    const points: readonly XY[] = [
      [near, SIZE],
      [0, near],
      [near, 0],
      [SIZE, near],
    ];
    const [x, y] = defined(points[side], 'side');
    return [left + x, top + y];
  };
  return {
    corners: [
      [left + SIZE, top + SIZE],
      [left, top + SIZE],
      [left, top],
      [left + SIZE, top],
    ],
    strands: strands.map(({ start, end, corner }) => [
      at(start),
      ...(corner ? [[left + corner[0] * 5, top + corner[1] * 5] as const] : []),
      at(end),
    ]),
  };
}

/** Squares in a grid with random strands, some of them not joined, and sometimes cropped. */
const designOf = (strands: fc.Arbitrary<{ start: Place; end: Place; corner: XY | null }>) =>
  fc
    .record({
      columns: fc.integer({ min: 1, max: 3 }),
      tiles: fc.array(fc.array(strands, { maxLength: 4 }), { minLength: 1, maxLength: 6 }),
      unjoined: fc.array(fc.nat(20), { maxLength: 3 }),
      crop: fc.array(fc.tuple(fc.nat(5), fc.nat(3)), { maxLength: 5 }),
    })
    .map(({ columns, tiles, unjoined, crop }) => {
      let number = 0;
      const drawn = drawDesign(
        tiles.map((strands, t) => drawSquare((t % columns) * SIZE, Math.floor(t / columns) * SIZE, strands)),
        () => !unjoined.includes(number++),
      );
      const placed = drawn.design.groups[0]?.tiles ?? [];
      const points = crop.flatMap(([t, vertex]): readonly CropPoint[] => {
        const tile = placed[t];
        return tile ? [{ kind: 'vertex', tile: tile.id, vertex }] : [];
      });
      return { strands: drawn.strands, design: { ...drawn.design, crop: { enabled: true, points } } };
    });

const randomDesign = designOf(strand);

const traceOne = (design: Design, strands: StrandTable): TracedGroup =>
  defined(traceAll(design, strands)[0], 'group');

const stepsOf = ({ path }: Strip, { strands }: TracedGroup) =>
  path.map(({ strand: { tile, strand: number }, reversed }) => {
    const { start, end } = defined(strands.get(tile)?.[number], 'strand');
    return { tile, strand: number, entry: reversed ? end : start, exit: reversed ? start : end };
  });

const isAcross = (a: StrandEnd, b: StrandEnd) => Math.abs(a.proportion - (1 - b.proportion)) < 0.001;
const isSameSpot = (a: StrandEnd, b: StrandEnd) => Math.abs(a.proportion - b.proportion) < 0.001;

function expectEveryStrandOnce(traced: TracedGroup): void {
  const used = traced.strips.flatMap((strip) =>
    strip.path.map(({ strand: { tile, strand: number } }) => `${tile}/${number}`),
  );
  const all = [...traced.strands].flatMap(([tile, strands]) => strands.map((_, i) => `${tile}/${i}`));
  expect([...used].sort()).toEqual(all.sort());
}

/** Strips go from edge to edge, and go on wherever they can. */
function expectSoundStrips(design: Design, traced: TracedGroup): void {
  const index = indexDesign(design);
  for (const strip of traced.strips) {
    const steps = stepsOf(strip, traced);
    steps.forEach((step, i) => {
      const next = steps[i + 1] ?? (strip.closed ? steps[0] : undefined);
      if (!next) return;
      const edge = defined(step.exit.edge, 'edge between two strands');
      const partner = defined(index.partner({ tile: step.tile, edge }), 'joined edge').edge;
      if (next.tile === step.tile && next.entry.edge === edge) {
        expect(isSameSpot(step.exit, next.entry)).toBe(true);
      } else {
        expect({ tile: next.tile, edge: next.entry.edge }).toEqual(partner);
        expect(isAcross(step.exit, next.entry)).toBe(true);
      }
    });
    if (strip.closed) continue;
    const [first, last] = [defined(steps[0], 'first strand'), defined(steps.at(-1), 'last strand')];
    expectNothingToGoOnIn(first.tile, first.strand, first.entry);
    expectNothingToGoOnIn(last.tile, last.strand, last.exit);
  }

  /** The end is on a crop line or an unjoined edge, or no strand across the edge fits it best. */
  function expectNothingToGoOnIn(tile: TracedGroup['group'] | string, number: number, end: StrandEnd) {
    const placed = defined(
      index.tiles(traced.group).find((other) => other.id === tile),
      'tile',
    );
    if (end.edge === null) return;
    const partner = index.partner({ tile: placed.id, edge: end.edge });
    if (!partner) return;
    const endsOn = (id: typeof placed.id, edge: EdgeIndex) =>
      defined(
        edgeEnds(defined(traced.strands.get(id), 'strands'), shapeEdges(index.tile(id).def.shape).length)[
          edge
        ],
        'ends',
      );
    const nearest = (ends: ReturnType<typeof endsOn>, to: { proportion: number; angle: number }) =>
      ends
        .filter((other) => Math.abs(other.proportion - (1 - to.proportion)) < 0.001)
        .reduce<(typeof ends)[number] | undefined>(
          (best, other) =>
            !best || Math.abs(other.angle - to.angle) < Math.abs(best.angle - to.angle) ? other : best,
          undefined,
        );
    const across = nearest(endsOn(partner.edge.tile, partner.edge.edge), end);
    if (!across) return;
    const back = nearest(endsOn(placed.id, end.edge), across);
    if (back?.strand !== number) return;
    // Cropping can take away the strand that one of the two fits best, and then the other one ends here.
    if (cropRegion(index)) return;
    // The strand across fits, so another strip must have bounced into it off the same edge.
    const bounced = traced.strips.some((strip) => {
      const steps = stepsOf(strip, traced);
      return steps.some((step, i) => {
        const before = steps.at(i - 1);
        return (
          before?.tile === partner.edge.tile &&
          step.tile === partner.edge.tile &&
          (before.strand === across.strand || step.strand === across.strand) &&
          before.exit.edge === partner.edge.edge &&
          step.entry.edge === partner.edge.edge
        );
      });
    });
    expect(bounced).toBe(true);
  }
}

describe('random designs', () => {
  test('every strand end belongs to one strip, and strips only end where nothing fits', async () => {
    await fc.assert(
      fc.property(randomDesign, ({ design, strands }) => {
        const traced = traceOne(design, strands);
        expectEveryStrandOnce(traced);
        expectSoundStrips(design, traced);
      }),
      { numRuns: 400, seed: 1 },
    );
  });

  test('strands that return to the edge they started from are used once too', async () => {
    await fc.assert(
      fc.property(designOf(fc.oneof(strand, loop)), ({ design, strands }) => {
        const traced = traceOne(design, strands);
        expectEveryStrandOnce(traced);
        expect(outlineStrips(design, traced)).toHaveLength(traced.strips.length);
      }),
      { numRuns: 100, seed: 2 },
    );
  });

  test('a strip is as long as its strands, extensions and tab together', async () => {
    await fc.assert(
      fc.property(randomDesign, ({ design, strands }) => {
        const traced = traceOne(design, strands);
        for (const strip of traced.strips) {
          const onStrands = strip.path.reduce((sum, { strand: { tile, strand: number } }) => {
            const { vertices } = defined(traced.strands.get(tile)?.[number], 'strand');
            return (
              sum +
              vertices.slice(1).reduce((length, vertex, i) => {
                const before = defined(vertices[i], 'vertex');
                return length + Math.hypot(vertex.x - before.x, vertex.y - before.y);
              }, 0)
            );
          }, 0);
          const extensions = (Number(strip.extended.start) + Number(strip.extended.end)) * 15;
          const tab = strip.closed ? totalLength(strip.lengths.slice(0, 1)) : 0;
          expect(Math.abs(totalLength(strip.lengths) - onStrands - extensions - tab)).toBeLessThan(1e-3);
        }
      }),
      { numRuns: 200, seed: 3 },
    );
  });

  test('every strip gets an outline', async () => {
    await fc.assert(
      fc.property(randomDesign, ({ design, strands }) => {
        const traced = traceOne(design, strands);
        expect(outlineStrips(design, traced)).toHaveLength(traced.strips.length);
      }),
      { numRuns: 100, seed: 4 },
    );
  });
});

describe('tracing does not depend on where a group is', () => {
  const canvasMove = fc.record({
    x: fc.double({ min: -2000, max: 2000, noNaN: true }),
    y: fc.double({ min: -2000, max: 2000, noNaN: true }),
    angle: fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
  });

  const moveCanvas = (design: Design, { x, y, angle }: { x: number; y: number; angle: number }): Design => {
    const move = compose(translation<'canvas'>(x, y), rotation<'canvas'>(angle));
    return {
      ...design,
      groups: design.groups.map((group) => ({ ...group, toCanvas: compose(move, group.toCanvas) })),
    };
  };
  const isCropped = (name: string) => cropRegion(indexDesign(openStored(corpusText(name)).design)) !== null;
  const cropped = DESIGNS.filter(isCropped);

  test.each(DESIGNS.filter((name) => !isCropped(name)))('%s', async (name) => {
    const { design, storedStrands } = openStored(corpusText(name));
    const original = traceAll(design, storedStrands);
    await fc.assert(
      fc.property(canvasMove, (move) => {
        expect(traceAll(moveCanvas(design, move), storedStrands)).toEqual(original);
      }),
      { numRuns: 2, seed: 5 },
    );
  });

  test('the corpus has cropped designs in it', () => {
    expect(cropped).toHaveLength(20);
  });

  // Rounding decides on which side of a crop line a strand starts, so here lengths are only nearly equal.
  test.each(cropped)('%s, which is cropped', async (name) => {
    const { design, storedStrands } = openStored(corpusText(name));
    const original = traceAll(design, storedStrands).flatMap((group) => group.strips);
    await fc.assert(
      fc.property(canvasMove, (move) => {
        const moved = traceAll(moveCanvas(design, move), storedStrands).flatMap((group) => group.strips);
        expect(moved.map(({ path, startsOver }) => ({ path, startsOver }))).toEqual(
          original.map(({ path, startsOver }) => ({ path, startsOver })),
        );
        moved.forEach(({ lengths }, i) => {
          expectLengths(lengths, defined(original[i], 'strip').lengths, 1e-4, `strip ${i}`);
        });
      }),
      { numRuns: 3, seed: 6 },
    );
  });
});
