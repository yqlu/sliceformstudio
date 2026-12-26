import type { ConstraintKind } from '../../core/optimize/constraint.ts';
import type { WhyNot } from '../../core/optimize/offers.ts';
import { UNITS } from '../../core/optimize/relation.ts';

/** With a space at the end if a number follows. */
export const RELATION_NAMES: Readonly<Record<ConstraintKind, string>> = {
  collinear: 'In one line',
  parallel: 'Parallel',
  perpendicular: 'At a right angle',
  equalLength: 'Equally long',
  bisect: 'Cross in the middle',
  angleOf: 'Angle of',
  lengthRatio: 'Lengths in the ratio',
  lengthDifference: 'Lengths differ by',
  keepAngle: 'Keep their angle',
  lengthOf: 'Length of',
  gradientOf: 'Slope of',
  keepLength: 'Keep its length',
  keepGradient: 'Keep its slope',
};

/** For fields. Nothing for a ratio. */
export const UNIT_SIGNS = { degrees: '°', px: 'px', ratio: undefined } as const;

/** With as many digits as anyone can see: 0.72 px, 41.5 px, 8.10°. */
export function amount(kind: ConstraintKind, value: number): string {
  const unit = UNITS[kind];
  const digits = unit === 'ratio' ? 3 : value < 9.995 ? 2 : value < 99.95 ? 1 : 0;
  const number = value.toFixed(digits);
  return unit === 'degrees' ? `${number}°` : unit === 'px' ? `${number} px` : number;
}

export const WHY_NOT: Readonly<Record<WhyNot, string>> = {
  dontCross: 'They don’t cross',
  nothingMoves: 'Nothing on them can move',
  cantBeMeasured: 'Not possible here',
};

export const LINE_GONE = 'Its line is gone';

/** What to say when someone picks a line that has no motif of its own. */
export const INFERRED_LINE = 'This line continues the one in the next tile. Pick that one instead.';
