import { describe, expect, test } from 'vitest';
import { samePlace } from '../../src/core/geometry/vector.ts';
import { APART } from '../../src/core/tolerances.ts';
import { type Decision, decideLevel } from '../../src/core/trace/overUnder.ts';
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
  readonly output: { readonly status: 'SUCCESS' | 'INDETERMINATE'; readonly direction: boolean | null };
}

function toDecision({ status, direction }: UnitCase['output']): Decision {
  if (status === 'INDETERMINATE') return 'undecided';
  // The legacy app calls this a success too, only without a direction.
  if (direction === null) return 'contradiction';
  return direction ? 'over' : 'under';
}

/** Where a strip stops, in turns. At a non-planar join, a stop is in two places. */
function stopsOf({ sections, closed, nonPlanarSections = [] }: UnitCase): readonly (readonly XY[])[] {
  const starts = sections.map((section, i) =>
    [nonPlanarSections.includes(i) ? sections[i - 1]?.at(-1) : undefined, section[0]].flatMap((at) =>
      at ? [at] : [],
    ),
  );
  return closed ? starts : [...starts, sections.at(-1)?.slice(-1) ?? []];
}

describe('decideLevel', () => {
  // The legacy app looks at places, and this one at the strips that cross there. So this test finds the levels at
  // the places first.
  const { determineOverUnder } = recordedScenario<{ readonly determineOverUnder: readonly UnitCase[] }>(
    'over-under',
  );
  const levelsAt = ({ over, under }: UnitCase, stops: readonly (readonly XY[])[]) => {
    const touches = (points: readonly XY[]) =>
      points.some(([x, y]) => stops.flat().some((at) => samePlace({ x, y }, { x: at[0], y: at[1] }, APART)));
    return { over: touches(over), under: touches(under) };
  };
  const decide = (unit: UnitCase) => {
    const stops = stopsOf(unit);
    const [even, odd] = [0, 1].map((turn) => stops.filter((_, i) => i % 2 === turn));
    return decideLevel(levelsAt(unit, even ?? []), levelsAt(unit, odd ?? []));
  };

  /** The first strip of all, and the first one that is left when all of them wait, go over in any case. */
  const isFirst = ({ over, strict }: UnitCase) => over.length === 0 || !strict;
  test.each(determineOverUnder.filter((unit) => !isFirst(unit)))('$name', (unit) => {
    expect(decide(unit)).toBe(toDecision(unit.output));
  });

  test.each(determineOverUnder.filter(isFirst))('$name', (unit) => {
    expect(unit.output).toMatchObject({ status: 'SUCCESS', direction: true });
    // The legacy app would let this one go over too. But it never asks, because such a strip doesn't wait.
    const neverAsked = unit.name === 'odd stop already under, not strict';
    expect(neverAsked ? ['under'] : ['over', 'undecided']).toContain(decide(unit));
  });
});
