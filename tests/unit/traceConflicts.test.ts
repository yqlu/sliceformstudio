import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex } from '../../src/core/brand.ts';
import { compose, type Point, translation } from '../../src/core/geometry/space.ts';
import { samePlace } from '../../src/core/geometry/vector.ts';
import type { CropPoint, Design, MeasuredGroup } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { edgeEnds } from '../../src/core/pattern/strand.ts';
import { APART } from '../../src/core/tolerances.ts';
import { Crossings } from '../../src/core/trace/crossings.ts';
import { pathOf } from '../../src/core/trace/path.ts';
import { sectionsOfPath } from '../../src/core/trace/sections.ts';
import type { TracedGroup } from '../../src/core/trace/strip.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { passagesOf } from '../support/passages.ts';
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

test.each(DESIGNS)('%s has none, however it is cropped', (name) => {
  // All strips end at the outside, and that always works. Crop lines often pass within a pixel of a crossing, and
  // there the legacy app takes the plain ends of the strips for more crossings.
  const { design, storedStrands } = openStored(corpusText(name));
  const tiles = design.groups.flatMap((group) => group.tiles.map((tile) => tile.id));
  let number = name.length;
  const random = (below: number) => {
    number = (number * 7919 + 104729) % 1299709;
    return number % below;
  };
  const points = (kind: CropPoint['kind']): readonly CropPoint[] =>
    Array.from({ length: tiles.length === 0 ? 0 : 4 }, () => {
      const tile = defined(tiles[random(tiles.length)], 'tile');
      if (kind === 'center') return { kind, tile };
      if (kind === 'vertex') return { kind, tile, vertex: random(3) };
      return { kind, edge: { tile, edge: edgeIndex(random(3), 3) } };
    });
  for (const kind of ['center', 'center', 'vertex', 'vertex', 'edgeMidpoint', 'edgeMidpoint'] as const) {
    const crop = { enabled: true, points: points(kind) };
    expect(conflictsOf({ ...design, crop }, storedStrands)).toEqual([]);
  }
});

test.each<{ name: string; about: string; at: readonly (readonly [CropPoint['kind'], number, number])[] }>([
  {
    name: 'old/labyrinth_two_groups',
    about: 'a strand runs along the crop line, and another one ends 0.00004 px beside it',
    at: [
      ['edgeMidpoint', 87, 1],
      ['edgeMidpoint', 22, 3],
      ['edgeMidpoint', 93, 5],
      ['edgeMidpoint', 38, 0],
      ['edgeMidpoint', 48, 7],
    ],
  },
  {
    name: 'old/garden_cropped_v02',
    about: 'segments in one line, 30 px apart, which rounding makes meet at their ends',
    at: [
      ['edgeMidpoint', 4, 5],
      ['center', 17, 0],
      ['edgeMidpoint', 26, 5],
      ['edgeMidpoint', 1, 1],
      ['edgeMidpoint', 16, 0],
      ['center', 9, 0],
    ],
  },
])('$name has none, cropped so that $about', ({ name, at }) => {
  const { design, storedStrands } = openStored(corpusText(name));
  const index = indexDesign(design);
  const tiles = design.groups.flatMap((group) => index.tiles(group.id));
  const points = at.map(([kind, position, number]): CropPoint => {
    const { id: tile, def } = defined(tiles[position], 'tile');
    if (kind === 'center') return { kind, tile };
    if (kind === 'vertex') return { kind, tile, vertex: number };
    return { kind, edge: { tile, edge: edgeIndex(number, shapeEdges(def.shape).length) } };
  });
  expect(conflictsOf({ ...design, crop: { enabled: true, points } }, storedStrands)).toEqual([]);
});

test('in random designs, all places where two strips cross on the same level', async () => {
  let found = 0;
  await fc.assert(
    fc.property(randomDesign, ({ design, strands }) => {
      for (const traced of traceAll(design, strands)) {
        const passages = passagesOf(design, traced);
        const isConflict = (at: Point<'group'>) =>
          traced.conflicts.some((other) => samePlace(other, at, APART));
        for (const one of passages) {
          const [other, ...more] = passages.filter((p) => p !== one && samePlace(p.at, one.at, APART));
          // Several crossings can be so close to each other that this check can't tell them apart.
          if (!other || more.length > 0) continue;
          const isOnSameLevel = (one.over && other.over) || (one.under && other.under);
          expect(isConflict(one.at)).toBe(isOnSameLevel);
          found += Number(isOnSameLevel);
        }
        for (const [i, at] of traced.conflicts.entries()) {
          expect(passages.filter((p) => samePlace(p.at, at, APART)).length).toBeGreaterThan(1);
          expect(traced.conflicts.slice(i + 1).some((other) => samePlace(other, at, APART))).toBe(false);
        }
      }
    }),
    { numRuns: 600, seed: 1 },
  );
  expect(found).toBeGreaterThan(50);
});

/** Whether some choice of the strips that start over leaves no two that cross on the same level. */
function canTakeTurns(design: Design, { group, strips, strands }: TracedGroup): boolean {
  const index = indexDesign(design);
  const tiles = new Map(
    index.tiles(group).map((placed) => {
      const own = defined(strands.get(placed.id), 'strands');
      const ends = edgeEnds(own, shapeEdges(placed.def.shape).length);
      return [placed.id, { placed, strands: own, ends, endsBeforeCropping: ends }];
    }),
  );
  const inSections = strips.map((strip) => {
    const path = pathOf(strip, tiles);
    return { path, sections: sectionsOfPath(path) };
  });
  const crossings = new Crossings(index, tiles, inSections);
  /** Whether the first strip starts over, for each of the others that are linked to it. */
  const starts: (boolean | undefined)[] = strips.map(() => undefined);
  const follow = (strip: number, over: boolean): boolean => {
    const known = starts[strip];
    if (known !== undefined) return known === over;
    starts[strip] = over;
    return defined(crossings.stops[strip], 'stops').every(
      (stop) =>
        !stop.onBothLevels &&
        crossings
          .across(stop)
          .every((other) => follow(other.strip, over === ((stop.position + other.position) % 2 === 1))),
    );
  };
  return strips.every((_, strip) => starts[strip] !== undefined || follow(strip, true));
}

test('in random designs, only if there is no way for the strips to take turns', async () => {
  const counts = { with: 0, without: 0 };
  await fc.assert(
    fc.property(randomDesign, ({ design, strands }) => {
      for (const traced of traceAll(design, strands)) {
        expect(traced.conflicts.length === 0).toBe(canTakeTurns(design, traced));
        counts[traced.conflicts.length > 0 ? 'with' : 'without']++;
      }
    }),
    { numRuns: 400, seed: 2 },
  );
  expect(Math.min(counts.with, counts.without)).toBeGreaterThan(30);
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

  test('none for three strands through one point, where each goes over one and under another', () => {
    expect(open('threeThroughOnePoint')).toEqual([]);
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
