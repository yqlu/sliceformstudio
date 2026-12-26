import type { Design } from '../model/design.ts';
import { type ParameterRange, snapToRange } from '../model/parameterRange.ts';
import type { ConstraintKind, SegmentRef, Wish } from './constraint.ts';
import { DEFAULT_WEIGHTS } from './evaluate.ts';
import { offBy, pointsOfWish } from './relation.ts';

/** One line that should be a certain way, or two that should have something in common. */
export type Lines<S> = readonly [S] | readonly [S, S];

interface OfferedKind {
  readonly kind: ConstraintKind;
  /** Few people need it. */
  readonly isRare: boolean;
}

/** In the order in which they are listed. It never changes. */
export const FOR_TWO_LINES: readonly OfferedKind[] = [
  { kind: 'collinear', isRare: false },
  { kind: 'parallel', isRare: false },
  { kind: 'perpendicular', isRare: false },
  { kind: 'equalLength', isRare: false },
  { kind: 'bisect', isRare: false },
  { kind: 'angleOf', isRare: true },
  { kind: 'lengthRatio', isRare: true },
  { kind: 'lengthDifference', isRare: true },
  { kind: 'keepAngle', isRare: true },
];
export const FOR_ONE_LINE: readonly OfferedKind[] = [
  { kind: 'lengthOf', isRare: false },
  { kind: 'gradientOf', isRare: false },
  { kind: 'keepLength', isRare: true },
  { kind: 'keepGradient', isRare: true },
];

type KindWithTarget = Extract<Wish<never>, { readonly target: number }>['kind'];

/** Angles between lines are the same from 90 to 180 degrees as from 90 back to 0. */
const ANGLE: ParameterRange = { initial: 0, min: 0, max: 180, step: 0.01 };
/** What someone can type for a kind. */
export const TARGET_RANGES: Readonly<Record<KindWithTarget, ParameterRange>> = {
  angleOf: ANGLE,
  gradientOf: ANGLE,
  lengthOf: { initial: 50, min: 1, max: 1000, step: 0.01 },
  lengthDifference: { initial: 0, min: 0, max: 1000, step: 0.01 },
  lengthRatio: { initial: 1, min: 0.01, max: 100, step: 0.001 },
};
export const WEIGHTS: ParameterRange = { initial: 1, min: 0.1, max: 100, step: 0.1 };

/** Why a relation can't be asked for. */
export type WhyNot = 'dontCross' | 'nothingMoves' | 'cantBeMeasured';

export type Offer =
  /** `value` is how far off it is, or how it is now for those with a number and those that keep something. */
  | { readonly kind: ConstraintKind; readonly value: number; readonly wish: Wish<SegmentRef> }
  | { readonly kind: ConstraintKind; readonly whyNot: WhyNot };

/** Whether these lines can have something in common, and how far off that is. */
export function offerFor(design: Design, kind: ConstraintKind, lines: Lines<SegmentRef>): Offer {
  const nothing = wishFor(kind, lines, 0);
  if (!nothing) return { kind, whyNot: 'cantBeMeasured' };
  const off = offBy(design, nothing);
  if (!off.ok) return { kind, whyNot: off.error.kind === 'cannotBisect' ? 'dontCross' : 'cantBeMeasured' };
  if (!keepsSomething(kind) && pointsOfWish(design, nothing).following.length === 0)
    return { kind, whyNot: 'nothingMoves' };
  const wish = wishFor(kind, lines, off.value);
  return wish ? { kind, value: off.value, wish } : { kind, whyNot: 'cantBeMeasured' };
}

export const keepsSomething = (kind: ConstraintKind): boolean =>
  kind === 'keepAngle' || kind === 'keepLength' || kind === 'keepGradient';

/** `now` is what a kind with a number starts with, and what the others keep. null if it takes another number of lines. */
function wishFor(kind: ConstraintKind, [a, b]: Lines<SegmentRef>, now: number): Wish<SegmentRef> | null {
  const weight = DEFAULT_WEIGHTS[kind];
  switch (kind) {
    case 'keepGradient':
    case 'keepLength':
      return { kind, weight, segments: [a], original: now };
    case 'gradientOf':
    case 'lengthOf':
      return { kind, weight, segments: [a], target: startValue(kind, now) };
    case 'keepAngle':
      return b ? { kind, weight, segments: [a, b], original: now } : null;
    case 'angleOf':
    case 'lengthRatio':
    case 'lengthDifference':
      return b ? { kind, weight, segments: [a, b], target: startValue(kind, now) } : null;
    default:
      return b ? { kind, weight, segments: [a, b] } : null;
  }
}

/** Near what there is now, but a number that people would type. */
const startValue = (kind: KindWithTarget, now: number): number =>
  kind === 'lengthRatio' ? snapToRange({ ...TARGET_RANGES[kind], step: 0.1 }, now) : Math.round(now);
