import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { apply, type Point } from '../../src/core/geometry/space.ts';
import { samePlace } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { type Decision, decideLevels, Levels, stopsByParity } from '../../src/core/trace/overUnder.ts';
import type { StripPoint } from '../../src/core/trace/sections.ts';
import type { TracedGroup } from '../../src/core/trace/strip.ts';
import { corpusText, DESIGNS, recordedScenario, type XY } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';

interface UnitCase {
  readonly name: string;
  readonly sections: readonly (readonly XY[])[];
  readonly closed: boolean;
  readonly over: readonly XY[];
  readonly under: readonly XY[];
  readonly strict: boolean;
  /** Sections that start at a non-planar join. */
  readonly nonPlanarSections?: readonly number[];
  readonly output: {
    readonly status: 'SUCCESS' | 'INDETERMINATE';
    readonly direction: boolean | null;
    readonly overAfter: readonly XY[];
    readonly underAfter: readonly XY[];
  };
}

const toPoint = ([x, y]: XY): Point<'group'> => ({ x, y });
const toPair = ({ x, y }: Point<'group'>): XY => [x, y];

function toDecision({ status, direction }: UnitCase['output']): Decision {
  if (status === 'INDETERMINATE') return { kind: 'undecided' };
  // The legacy app calls this a success too, only without a direction.
  if (direction === null) return { kind: 'contradiction' };
  return { kind: 'decided', firstOver: direction };
}

describe('decideLevels', () => {
  const { determineOverUnder } = recordedScenario<{ readonly determineOverUnder: readonly UnitCase[] }>(
    'over-under',
  );
  test.each(determineOverUnder)('$name', ({ sections, closed, over, under, strict, output, ...rest }) => {
    const points = sections.map((section) =>
      section.map((at): StripPoint => ({ kind: 'corner', at: toPoint(at) })),
    );
    const nonPlanar = new Set(rest.nonPlanarSections?.map((i) => points[i]?.[0]));
    const levels = new Levels();
    levels.over.add(over.map(toPoint));
    levels.under.add(under.map(toPoint));
    const stops = stopsByParity(points, closed, (point) => nonPlanar.has(point));
    expect(decideLevels(stops, levels, strict)).toEqual(toDecision(output));
    expect(levels.over.points.map(toPair)).toEqual(output.overAfter);
    expect(levels.under.points.map(toPair)).toEqual(output.underAfter);
  });
});

/** Every crossing of every strip, in order along it, taking turns between over and under. */
function crossingsOf(design: Design, { strips, strands }: TracedGroup) {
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
        ...(entry.crosses && !bounced ? [entry.point] : []),
        ...inside,
        ...(exit.crosses && isLastEnd ? [exit.point] : []),
      ].map((point) => apply(index.tile(tile).toGroup, point));
    });
    return points.map((at, i) => ({ at, over: startsOver === (i % 2 === 0) }));
  });
}

/** Places where two strips cross and both go over or both under. */
function badCrossings(design: Design, traced: TracedGroup): number {
  const sorted = crossingsOf(design, traced).sort((a, b) => a.at.x - b.at.x);
  let count = 0;
  sorted.forEach((one, i) => {
    for (let j = i + 1; j < sorted.length; j++) {
      const other = defined(sorted[j], 'crossing');
      if (other.at.x - one.at.x >= 1) break;
      if (samePlace(one.at, other.at) && one.over === other.over) count++;
    }
  });
  return count;
}

test('wherever two strips cross, one goes over and the other under', () => {
  const bad = DESIGNS.flatMap((name) => {
    const { design, storedStrands } = openStored(corpusText(name));
    const count = traceAll(design, storedStrands)
      .map((group) => badCrossings(design, group))
      .reduce((sum, n) => sum + n, 0);
    return count > 0 ? [[name, count]] : [];
  });
  // Its strips can't alternate. The legacy app doesn't say so, and neither does this one yet.
  expect(bad).toEqual([['old/fireworks_175_tiles', 24]]);
});
