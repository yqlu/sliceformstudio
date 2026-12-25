import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { apply, compose, type Point, translation } from '../../src/core/geometry/space.ts';
import { samePlace } from '../../src/core/geometry/vector.ts';
import type { Design, MeasuredGroup } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import type { TracedGroup } from '../../src/core/trace/strip.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { randomDesign } from '../support/randomDesign.ts';
import { corpusText, DESIGNS, recordedScenario, type XY } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';
import { type DrawnTile, drawDesign } from '../support/traceDrawing.ts';

const conflictsOf = (design: Design, strands: StrandTable): readonly XY[] =>
  traceAll(design, strands).flatMap((group) =>
    group.conflicts.map(({ x, y }): XY => [Number(x.toFixed(2)), Number(y.toFixed(2))]),
  );

// In its recording, old/fireworks_175_tiles has 24 of them, but only because a loop has the wrong section at its
// seam there.
test.each(DESIGNS)('%s has none', (name) => {
  const { design, storedStrands } = openStored(corpusText(name));
  expect(conflictsOf(design, storedStrands)).toEqual([]);
});

interface Passage {
  readonly at: Point<'group'>;
  readonly over: boolean;
  readonly under: boolean;
}

/** Walks along every strip and takes turns between over and under. */
function passagesOf(design: Design, { strips, strands }: TracedGroup): readonly Passage[] {
  const index = indexDesign(design);
  return strips.flatMap(({ path, closed, startsOver }) => {
    const steps = path.map(({ strand: { tile, strand: number }, reversed }) => {
      const strand = defined(strands.get(tile)?.[number], 'strand');
      const [entry, exit] = reversed ? [strand.end, strand.start] : [strand.start, strand.end];
      const inside = strand.crossings.map((crossing) => crossing.point);
      return { tile, entry, exit, inside: reversed ? inside.toReversed() : inside };
    });
    const points = steps.flatMap(({ tile, entry, exit, inside }, i) => {
      const before = i > 0 || closed ? steps.at(i - 1) : undefined;
      const bounced = before?.tile === tile && before.exit.edge === entry.edge;
      const isLastEnd = !closed && i === steps.length - 1;
      return [
        ...((entry.crosses || before?.exit.crosses) && !bounced ? [entry.point] : []),
        ...inside,
        ...(exit.crosses && isLastEnd ? [exit.point] : []),
      ].map((point) => apply(index.tile(tile).toGroup, point));
    });
    const comesBackTurned = closed && points.length % 2 === 1;
    return points.map((at, i) => {
      const over = startsOver === (i % 2 === 0);
      return i === 0 && comesBackTurned ? { at, over: true, under: true } : { at, over, under: !over };
    });
  });
}

test('in random designs, all places where two strips cross on the same level', async () => {
  let found = 0;
  await fc.assert(
    fc.property(randomDesign, ({ design, strands }) => {
      for (const traced of traceAll(design, strands)) {
        const passages = passagesOf(design, traced);
        const isConflict = (at: Point<'group'>) => traced.conflicts.some((other) => samePlace(other, at));
        for (const one of passages) {
          const [other, ...more] = passages.filter((p) => p !== one && samePlace(p.at, one.at));
          // Several crossings can be so close to each other that this check can't tell them apart.
          if (!other || more.length > 0) continue;
          const isOnSameLevel = (one.over && other.over) || (one.under && other.under);
          expect(isConflict(one.at)).toBe(isOnSameLevel);
          found += Number(isOnSameLevel);
        }
        for (const [i, at] of traced.conflicts.entries()) {
          expect(passages.filter((p) => samePlace(p.at, at)).length).toBeGreaterThan(1);
          expect(traced.conflicts.slice(i + 1).some((other) => samePlace(other, at))).toBe(false);
        }
      }
    }),
    { numRuns: 400, seed: 1 },
  );
  expect(found).toBeGreaterThan(50);
});

describe('in one tile', () => {
  // A level strip and an arch cross at x = -110 and x = -40. Other strips end between the two and cross only one of
  // them. If one level fits at the first crossing, it doesn't at the second, and the legacy app doesn't say so.
  const { designs } = recordedScenario<{
    readonly designs: readonly { readonly name: string; readonly input: string }[];
  }>('over-under');
  const open = (name: string) => {
    const { input } = defined(
      designs.find((design) => design.name === name),
      name,
    );
    const { design, storedStrands } = openStored(input);
    return conflictsOf(design, storedStrands);
  };

  test('none if no strip ends in between', () => {
    expect(open('consistent')).toEqual([]);
  });

  test.each(['evenAgainstEven', 'evenAgainstOdd', 'oddAgainstOdd'])('one of the crossings: %s', (name) => {
    expect(open(name)).toEqual([[-110, 110]]);
  });

  test('three strands through one point, which is listed once', () => {
    expect(open('threeThroughOnePoint')).toEqual([[75, 43.3]]);
  });
});

test('more than two strips through one point of an edge, which is listed once', () => {
  const [{ input } = { input: '' }] = recordedScenario<readonly { readonly input: string }[]>('strip-joints');
  const { design, storedStrands } = openStored(input);
  expect(conflictsOf(design, storedStrands)).toEqual([[-75, 100]]);
});

const square = (left: number, top: number, strands: DrawnTile['strands']): DrawnTile => ({
  corners: [
    [left, top],
    [left + 100, top],
    [left + 100, top + 100],
    [left, top + 100],
  ],
  strands,
});

/** The same group with one tile moved, and all of the joins of that tile made non-planar. */
function pulledApart(design: Design, position: number, x: number, y: number): Design {
  const [group] = design.groups;
  if (group?.kind !== 'measured') throw new Error('Expected a measured group');
  const moved = defined(group.tiles[position], 'tile').id;
  const isMoved = ({ a, b }: MeasuredGroup['planarJoins'][number]) => a.tile === moved || b.tile === moved;
  return {
    ...design,
    groups: [
      {
        ...group,
        tiles: group.tiles.map((tile) =>
          tile.id === moved ? { ...tile, toGroup: compose(translation<'group'>(x, y), tile.toGroup) } : tile,
        ),
        planarJoins: group.planarJoins.filter((join) => !isMoved(join)),
        nonPlanarJoins: group.planarJoins.filter(isMoved),
      },
    ],
  };
}

describe('at edges', () => {
  /** A level strip and an arch cross at two edges, and one more strip ends between them, at (200, 40). */
  const arch = drawDesign([
    square(0, 0, [
      [
        [0, 60],
        [100, 60],
      ],
      [
        [80, 100],
        [100, 60],
      ],
    ]),
    square(100, 0, [
      [
        [100, 60],
        [200, 60],
      ],
      [
        [100, 60],
        [120, 20],
        [200, 20],
      ],
      [
        [150, 0],
        [200, 40],
      ],
    ]),
    square(200, 0, [
      [
        [200, 60],
        [300, 60],
      ],
      [
        [200, 20],
        [280, 20],
        [300, 60],
      ],
    ]),
    square(300, 0, [
      [
        [300, 60],
        [400, 60],
      ],
      [
        [300, 60],
        [320, 100],
      ],
    ]),
  ]);
  /** A loop around the corner that four tiles share, and a strip that ends in it, at (120, 100). */
  const loop = drawDesign([
    square(0, 0, [
      [
        [60, 100],
        [60, 60],
        [100, 60],
      ],
      [
        [60, 0],
        [100, 60],
      ],
    ]),
    square(100, 0, [
      [
        [100, 60],
        [140, 60],
        [140, 100],
      ],
      [
        [100, 60],
        [120, 100],
      ],
    ]),
    square(0, 100, [
      [
        [60, 100],
        [60, 140],
        [100, 140],
      ],
    ]),
    square(100, 100, [
      [
        [140, 100],
        [140, 140],
        [100, 140],
      ],
    ]),
  ]);

  test('one of two crossings', () => {
    expect(conflictsOf(arch.design, arch.strands)).toEqual([[100, 60]]);
  });

  test('a loop with an odd number of crossings, which comes back to the first one on the other level', () => {
    const [group] = traceAll(loop.design, loop.strands);
    expect(group?.strips.map(({ closed, path }) => ({ closed, strands: path.length }))).toEqual([
      { closed: true, strands: 4 },
      { closed: false, strands: 2 },
    ]);
    expect(conflictsOf(loop.design, loop.strands)).toEqual([[100, 60]]);
  });

  test('a crossing at a non-planar join is in two places and listed at one of them', () => {
    expect(conflictsOf(pulledApart(arch.design, 0, -50, 0), arch.strands)).toEqual([[50, 60]]);
    expect(conflictsOf(pulledApart(loop.design, 1, 0, -50), loop.strands)).toEqual([[100, 60]]);
  });
});

test('strips of tiles that lie on top of each other do not cross', () => {
  const tile = square(0, 0, [
    [
      [0, 40],
      [100, 50],
    ],
  ]);
  const other = square(0, 0, [
    [
      [0, 50],
      [100, 40],
    ],
  ]);
  const { design, strands } = drawDesign([tile, other]);
  expect(conflictsOf(design, strands)).toEqual([]);
});
