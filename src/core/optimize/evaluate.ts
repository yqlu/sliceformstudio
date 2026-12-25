import { assertNever, err, ok, type Result } from '../brand.ts';
import type { Line } from '../geometry/vector.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import type { Constraint, ConstraintKind, SegmentRef } from './constraint.ts';
import { offeredVariables, sameVariable } from './handles.ts';
import { angleBetweenLines, bisection, collinearity, gradient, lengthOf } from './measure.ts';
import { asDesigned, type ConstraintProblem, locate, type Trial } from './trial.ts';

/** Multiplies the value in the total. */
export const DEFAULT_WEIGHTS: Readonly<Record<ConstraintKind, number>> = {
  parallel: 1,
  perpendicular: 1,
  collinear: 1,
  equalLength: 1,
  bisect: 1,
  keepGradient: 10,
  keepLength: 1,
  keepAngle: 10,
  gradientOf: 1,
  lengthOf: 1,
  angleOf: 1,
  lengthRatio: 1,
  lengthDifference: 1,
};

type KindWithTarget = Extract<Constraint, { readonly target: number }>['kind'];
/** Degrees, px or a plain ratio. */
export const DEFAULT_TARGETS: Readonly<Record<KindWithTarget, number>> = {
  gradientOf: 0,
  lengthOf: 50,
  angleOf: 0,
  lengthRatio: 1,
  lengthDifference: 0,
};

type Value = Result<number, ConstraintProblem>;

/** How far a design is from meeting a constraint, before weighting. 0 when it is met exactly. */
export const constraintValue = (design: Design, constraint: Constraint): Value =>
  evaluate(asDesigned(indexDesign(design)), constraint);

type KeepRequest =
  | { readonly kind: 'keepGradient' | 'keepLength'; readonly segments: readonly [SegmentRef] }
  | { readonly kind: 'keepAngle'; readonly segments: readonly [SegmentRef, SegmentRef] };

/** What a keep* constraint has to remember when it is made: the value to hold on to. */
export function originalOf(design: Design, keep: KeepRequest): Value {
  const trial = asDesigned(indexDesign(design));
  switch (keep.kind) {
    case 'keepGradient':
      return one(trial, keep.segments, gradient);
    case 'keepLength':
      return one(trial, keep.segments, lengthOf);
    case 'keepAngle':
      return two(trial, keep.segments, angleBetweenLines);
    default:
      return assertNever(keep);
  }
}

export function evaluate(trial: Trial, constraint: Constraint): Value {
  const value = measured(trial, constraint);
  if (!value.ok) return value;
  return Number.isFinite(value.value * constraint.weight) ? value : err({ kind: 'notANumber' });
}

function measured(trial: Trial, constraint: Constraint): Value {
  switch (constraint.kind) {
    case 'parallel':
      return two(trial, constraint.segments, angleBetweenLines);
    case 'perpendicular':
      return two(trial, constraint.segments, (a, b) => Math.abs(angleBetweenLines(a, b) - 90));
    case 'collinear': {
      const [first, second] = constraint.segments;
      const varies = (segment: SegmentRef) => {
        const located = locate(trial, segment);
        return (
          located.ok &&
          offeredVariables(located.value, segment).some(({ variable }) =>
            constraint.vary.some((varied) => sameVariable(variable, varied)),
          )
        );
      };
      const target = !varies(first) ? 'first' : !varies(second) ? 'second' : 'midpoints';
      return two(trial, constraint.segments, (a, b) => collinearity(a, b, target));
    }
    case 'equalLength':
      return two(trial, constraint.segments, (a, b) => Math.abs(lengthOf(a) - lengthOf(b)));
    case 'bisect': {
      const value = two(trial, constraint.segments, bisection);
      if (!value.ok) return value;
      return value.value === null ? err({ kind: 'cannotBisect' }) : ok(value.value);
    }
    case 'keepGradient':
      // The factor 10 comes on top of the default weight of 10.
      return one(trial, constraint.segments, (a) => Math.abs(constraint.original - gradient(a)) * 10);
    case 'keepLength':
      return one(trial, constraint.segments, (a) => Math.abs(constraint.original - lengthOf(a)));
    case 'keepAngle':
      return two(trial, constraint.segments, (a, b) =>
        Math.abs(constraint.original - angleBetweenLines(a, b)),
      );
    case 'gradientOf':
      return one(trial, constraint.segments, (a) => Math.abs(gradient(a) - constraint.target));
    case 'lengthOf':
      return one(trial, constraint.segments, (a) => Math.abs(lengthOf(a) - constraint.target));
    case 'angleOf':
      return two(trial, constraint.segments, (a, b) => Math.abs(angleBetweenLines(a, b) - constraint.target));
    case 'lengthRatio':
      return two(trial, constraint.segments, (a, b) =>
        Math.abs(lengthOf(a) / lengthOf(b) - constraint.target),
      );
    case 'lengthDifference':
      return two(trial, constraint.segments, (a, b) =>
        Math.abs(Math.abs(lengthOf(a) - lengthOf(b)) - constraint.target),
      );
    default:
      return assertNever(constraint);
  }
}

function one<T>(
  trial: Trial,
  [segment]: readonly [SegmentRef],
  measure: (ends: Line<'canvas'>) => T,
): Result<T, ConstraintProblem> {
  const located = locate(trial, segment);
  return located.ok ? ok(measure(located.value.ends)) : located;
}

function two<T>(
  trial: Trial,
  [first, second]: readonly [SegmentRef, SegmentRef],
  measure: (first: Line<'canvas'>, second: Line<'canvas'>) => T,
): Result<T, ConstraintProblem> {
  const a = locate(trial, first);
  if (!a.ok) return a;
  const b = locate(trial, second);
  return b.ok ? ok(measure(a.value.ends, b.value.ends)) : b;
}
