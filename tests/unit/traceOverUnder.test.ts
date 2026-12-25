import { describe, expect, test } from 'vitest';
import type { Point } from '../../src/core/geometry/space.ts';
import { type Decision, decideLevels, Levels, stopsByParity } from '../../src/core/trace/overUnder.ts';
import type { StripPoint } from '../../src/core/trace/sections.ts';
import { recordedScenario, type XY } from '../support/recordings.ts';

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
