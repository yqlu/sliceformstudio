import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, type TileId } from '../../src/core/brand.ts';
import { cropRegion } from '../../src/core/crop/crop.ts';
import { compose, rotation, translation } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import type { StrandEnd } from '../../src/core/pattern/strand.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import type { Strip, TracedGroup } from '../../src/core/trace/strip.ts';
import { totalLength } from '../../src/core/trace/stripTotals.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { expectLengths } from '../support/compare.ts';
import { randomDesign } from '../support/randomDesign.ts';
import { corpusText, DESIGNS } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';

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

/** Strips go from edge to edge: straight across, or back into the same tile. */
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
  }
}

/** Every place where a strip goes on from one strand end in another, by the numbers strands have uncropped. */
function jointsOf(traced: TracedGroup): readonly string[] {
  const name = (tile: TileId, number: number, atStart: boolean) =>
    `${tile}/${defined(traced.strands.get(tile)?.[number], 'strand').source}/${atStart ? 'start' : 'end'}`;
  return traced.strips
    .flatMap(({ path, closed }) =>
      path.flatMap(({ strand: from, reversed }, i) => {
        const next = path[i + 1] ?? (closed ? path[0] : undefined);
        if (!next) return [];
        const ends = [
          name(from.tile, from.strand, reversed),
          name(next.strand.tile, next.strand.strand, !next.reversed),
        ];
        return [ends.sort().join(' - ')];
      }),
    )
    .sort();
}

/** The ends that strips stop at, though they are on a joined edge. */
function looseEnds(design: Design, traced: TracedGroup) {
  const index = indexDesign(design);
  return traced.strips
    .filter((strip) => !strip.closed)
    .flatMap((strip) => {
      const steps = stepsOf(strip, traced);
      const [first, last] = [defined(steps[0], 'first strand'), defined(steps.at(-1), 'last strand')];
      return [
        { tile: first.tile, end: first.entry },
        { tile: last.tile, end: last.exit },
      ].flatMap(({ tile, end }) => {
        const partner = end.edge === null ? undefined : index.partner({ tile, edge: end.edge })?.edge;
        return partner ? [{ tile, end, partner }] : [];
      });
    });
}

describe('random designs', () => {
  test('every strand belongs to one strip', async () => {
    await fc.assert(
      fc.property(randomDesign, ({ design, strands }) => {
        const traced = traceOne(design, strands);
        expectEveryStrandOnce(traced);
        expectSoundStrips(design, traced);
      }),
      { numRuns: 400, seed: 1 },
    );
  });

  test('strips only end at an edge if there is nothing left to go on in', async () => {
    await fc.assert(
      fc.property(randomDesign, ({ design: cropped, strands }) => {
        const design = { ...cropped, crop: { ...cropped.crop, enabled: false } };
        const loose = looseEnds(design, traceOne(design, strands));
        loose.forEach((one, i) => {
          for (const other of loose.slice(i + 1)) {
            // Two that are left in one tile bounce into each other.
            const inOneTile = one.tile === other.tile && one.end.edge === other.end.edge;
            expect(inOneTile && isSameSpot(one.end, other.end)).toBe(false);
          }
        });
      }),
      { numRuns: 400, seed: 2 },
    );
  });

  test('it makes no difference which tile comes first', async () => {
    await fc.assert(
      fc.property(randomDesign, ({ design, strands }) => {
        const backwards = design.groups.map((group) =>
          group.kind === 'measured' ? { ...group, tiles: group.tiles.toReversed() } : group,
        );
        const joints = jointsOf(traceOne(design, strands));
        expect(jointsOf(traceOne({ ...design, groups: backwards }, strands))).toEqual(joints);
      }),
      { numRuns: 200, seed: 3 },
    );
  });

  test('cropping cuts strips, and otherwise they go on as before', async () => {
    // The legacy app looks for the angle of a strand, which changes if it is cut close to its first corner. Then it
    // ends the strip at the edge.
    await fc.assert(
      fc.property(randomDesign, ({ design, strands }) => {
        const traced = traceOne(design, strands);
        const left = new Set(
          [...traced.strands].flatMap(([tile, own]) =>
            own.flatMap(({ source, start, end }) => [
              ...(start.edge === null ? [] : [`${tile}/${source}/start`]),
              ...(end.edge === null ? [] : [`${tile}/${source}/end`]),
            ]),
          ),
        );
        const uncropped = { ...design, crop: { ...design.crop, enabled: false } };
        const joints = jointsOf(traceOne(uncropped, strands));
        const expected = joints.filter((joint) => joint.split(' - ').every((end) => left.has(end)));
        expect(jointsOf(traced)).toEqual(expected);
      }),
      { numRuns: 400, seed: 4 },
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
          const [first = []] = strip.lengths;
          const tab = strip.lengths.length > 2 ? first : first.slice(0, 1);
          const tabLength = strip.closed ? totalLength([tab]) : 0;
          expect(Math.abs(totalLength(strip.lengths) - onStrands - extensions - tabLength)).toBeLessThan(
            1e-3,
          );
        }
      }),
      { numRuns: 200, seed: 5 },
    );
  });

  test('every strip gets an outline', async () => {
    await fc.assert(
      fc.property(randomDesign, ({ design, strands }) => {
        const traced = traceOne(design, strands);
        expect(outlineStrips(design, traced)).toHaveLength(traced.strips.length);
      }),
      { numRuns: 100, seed: 6 },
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
      { numRuns: 2, seed: 7 },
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
      { numRuns: 3, seed: 8 },
    );
  });
});
