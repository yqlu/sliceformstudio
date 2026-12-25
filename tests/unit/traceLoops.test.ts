import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, type TileId } from '../../src/core/brand.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { StrandEnd } from '../../src/core/pattern/strand.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import type { Strip, StripLengths, TracedGroup } from '../../src/core/trace/strip.ts';
import { corpusText, recordedScenario } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';
import { type DrawnTile, drawDesign } from '../support/traceDrawing.ts';
import { expectOutlines } from '../support/traceOutlines.ts';

interface LoopStep {
  readonly tile: TileId;
  readonly entry: StrandEnd;
  readonly exit: StrandEnd;
  /** Where it crosses others, as px from where the strip enters. */
  readonly crossings: readonly number[];
  readonly length: number;
}

function stepsOf({ path }: Strip, strands: TracedGroup['strands']): readonly LoopStep[] {
  return path.map(({ strand: { tile, strand: number }, reversed }) => {
    const { start, end, vertices, crossings } = defined(strands.get(tile)?.[number], 'strand');
    const reached = vertices.map((_, i) =>
      vertices
        .slice(1, i + 1)
        .reduce((sum, vertex, j) => sum + distance(vertex, defined(vertices[j], 'vertex')), 0),
    );
    const length = defined(reached.at(-1), 'length');
    const along = crossings.map(({ segment, point }) => {
      const from = defined(vertices[segment], 'vertex');
      return defined(reached[segment], 'length') + distance(from, point);
    });
    return reversed
      ? { tile, entry: end, exit: start, crossings: along.map((at) => length - at).reverse(), length }
      : { tile, entry: start, exit: end, crossings: along, length };
  });
}

/** Whether the loop crosses another strip where it enters one of its strands. */
function crossesBefore(steps: readonly LoopStep[], i: number): boolean {
  const [from, to] = [defined(steps.at(i - 1), 'strand'), defined(steps[i], 'strand')];
  return from.exit.crosses && !(from.tile === to.tile && from.exit.edge === to.entry.edge);
}

/** The same loop, starting with another strand. `startsOver` goes with the first crossing from there on. */
function startingAt(strip: Strip, skipped: number, strands: TracedGroup['strands']): Strip {
  const steps = stepsOf(strip, strands);
  const passed = steps
    .slice(0, skipped)
    .reduce((sum, { crossings }, i) => sum + crossings.length + Number(crossesBefore(steps, i)), 0);
  return {
    ...strip,
    path: [...strip.path.slice(skipped), ...strip.path.slice(0, skipped)],
    startsOver: strip.startsOver === (passed % 2 === 0),
  };
}

/** How far it is from each crossing of a loop to the next one, starting at the first. */
function betweenCrossings(strip: Strip, strands: TracedGroup['strands']): readonly number[] {
  const steps = stepsOf(strip, strands);
  let before = 0;
  const crossings = steps.flatMap(({ crossings, length }, i) => {
    const at = [...(crossesBefore(steps, i) ? [0] : []), ...crossings].map((x) => before + x);
    before += length;
    return at;
  });
  return crossings.map((at, i) => (crossings[i + 1] ?? defined(crossings[0], 'crossing') + before) - at);
}

/** The same for the slits in a strip's lengths. Fails if those in the tab aren't where the first ones are. */
function betweenSlits({ lengths }: Strip, around: number): readonly number[] {
  let reached = 0;
  const slits = lengths.flatMap((segment) => {
    const at = segment.map((length) => {
      reached += length;
      return reached;
    });
    return at.slice(0, -1);
  });
  const [first = 0] = slits;
  const isSame = (a: number, b: number) => Math.abs(a - b) < 0.001;
  const again = slits.filter((at) => at > around + 0.001);
  expect(again.every((at) => slits.some((other) => isSame(at - around, other)))).toBe(true);
  const once = slits.filter((at) => !again.includes(at));
  // A loop that starts at a crossing has the slit for it just before the tab.
  const startsAtCrossing = once.some((at) => isSame(at, around));
  const all = startsAtCrossing ? [0, ...once] : [...once, first + around];
  return all.slice(1).map((at, i) => at - defined(all[i], 'slit'));
}

const NAMES = ['gallery/estuary', 'gallery/garden_colored', 'old/fireworks_175_tiles'];
const SMALL = [
  'loop creased at the seam',
  'loop straight at the seam',
  'loop without creases',
  'loop of one strand',
];
const small = recordedScenario<readonly { readonly name: string; readonly input: string }[]>('strip-joints');

describe.each([
  ...NAMES.map((name) => ({ name, text: corpusText(name) })),
  ...small.filter(({ name }) => SMALL.includes(name)).map(({ name, input }) => ({ name, text: input })),
])('$name', ({ text }) => {
  const { design, storedStrands } = openStored(text);
  const traced = traceAll(design, storedStrands);

  test('its slits are where it crosses other strips', () => {
    for (const { strips, strands } of traced) {
      for (const strip of strips.filter(({ closed }) => closed)) {
        const around = stepsOf(strip, strands).reduce((sum, { length }) => sum + length, 0);
        const slits = betweenSlits(strip, around);
        const crossings = betweenCrossings(strip, strands);
        expect(slits).toHaveLength(crossings.length);
        slits.forEach((length, i) => {
          expect(length).toBeCloseTo(defined(crossings[i], 'length'), 3);
        });
      }
    }
  });

  // It makes no difference which strand a loop is said to start with.
  test.each([1, 2, 5])('drawn from %d strands further on', (skipped) => {
    let loops = 0;
    const turned = traced.map((group) => ({
      ...group,
      strips: group.strips.map((strip) => {
        if (!strip.closed) return strip;
        loops++;
        return startingAt(strip, skipped % strip.path.length, group.strands);
      }),
    }));
    expect(loops).toBeGreaterThan(0);
    const flat = (groups: readonly TracedGroup[]) =>
      groups.map((group) =>
        outlineStrips(design, group).map((outline) =>
          outline.map((polygon) => polygon.flatMap(({ x, y }) => [x, y])),
        ),
      );
    expectOutlines(
      turned.map((group) => outlineStrips(design, group)),
      flat(traced),
      0.01,
    );
  });
});

test('a loop with a slit right on a crease does not start with it', () => {
  // The strip starts straight on the first tile and then has a corner on another strand. It runs through the second tile
  // against the direction of its strand, or not.
  const level: DrawnTile['strands'][number] = [
    [0, 50],
    [100, 50],
  ];
  const bent: DrawnTile['strands'][number] = [
    [100, 50],
    [140, 50],
    [150, 20],
    [160, 50],
    [200, 50],
  ];
  const upright: DrawnTile['strands'][number] = [
    [140, 0],
    [140, 100],
  ];
  const slope = Number(Math.hypot(10, 30).toFixed(6));
  for (const strand of [bent, bent.toReversed()]) {
    const { design, strands } = drawDesign([
      { corners: rectangle(0, 100), strands: [level] },
      { corners: rectangle(100, 200), strands: [strand, upright] },
    ]);
    const [group] = design.groups;
    if (group?.kind !== 'measured') throw new Error('Expected a measured group');
    const [left, right] = group.tiles.map(({ id }) => id);
    if (!left || !right) throw new Error('Expected two tiles');
    const ends = { a: { tile: right, edge: edgeIndex(1, 4) }, b: { tile: left, edge: edgeIndex(3, 4) } };
    const [traced] = traceAll({ ...design, groups: [{ ...group, nonPlanarJoins: [ends] }] }, strands);
    const [loop] = defined(traced, 'group').strips;
    expect(loop?.closed).toBe(true);
    expect(loop?.lengths).toEqual([[slope], [slope], [180, 0], [slope]]);
  }
});

const rectangle = (from: number, to: number): DrawnTile['corners'] => [
  [from, 0],
  [to, 0],
  [to, 100],
  [from, 100],
];

/** The lengths of a level strand that is a loop, because the left edge of its tile is joined to the right edge. */
function lengthsOfLevelLoop(...others: DrawnTile['strands']): StripLengths | undefined {
  const level: DrawnTile['strands'][number] = [
    [0, 50],
    [100, 50],
  ];
  const { design, strands } = drawDesign([{ corners: rectangle(0, 100), strands: [level, ...others] }]);
  const [group] = design.groups;
  if (group?.kind !== 'measured') throw new Error('Expected a measured group');
  const tile = defined(group.tiles[0], 'tile').id;
  const nonPlanarJoins = [{ a: { tile, edge: edgeIndex(1, 4) }, b: { tile, edge: edgeIndex(3, 4) } }];
  const [traced] = traceAll({ ...design, groups: [{ ...group, nonPlanarJoins }] }, strands);
  const [loop] = defined(traced, 'group').strips;
  expect(loop?.closed).toBe(true);
  return loop?.lengths;
}

/** Crosses the level strand at `x`. */
const across = (x: number, slope = 0): DrawnTile['strands'][number] => [
  [x - slope, 0],
  [x + slope, 100],
];

test('a loop of one strand that runs straight on where it closes', () => {
  expect(lengthsOfLevelLoop(across(30), across(70))).toEqual([[40, 60, 40]]);
});

test('a loop that three strips cross at one point does not start between their slits', () => {
  expect(lengthsOfLevelLoop(across(30), across(30, 10), across(70))).toEqual([[40, 60, 0, 40]]);
  expect(lengthsOfLevelLoop(across(30), across(30, 10), across(30, 20))).toEqual([[100, 0, 0, 100]]);
  expect(lengthsOfLevelLoop(across(30), across(30.2, 10), across(70))).toEqual([
    [39.8, 60, expect.closeTo(0.2, 6), 39.8],
  ]);
});
