import { defined, ok, type Result } from '../brand.ts';
import type { Design } from '../model/design.ts';
import type { Constraint } from './constraint.ts';
import { createObjective, type Optimized, type OptimizeError, REFUSED } from './objective.ts';
import { powell } from './search.ts';

/** The search ends when a round gains less than this, and looks 10 times closer along each direction. */
const PRECISION = 0.001;

export interface OptimizeProgress {
  /** How many sets of motifs have been tried. */
  readonly tried: number;
  /** The lowest total so far. */
  readonly best: number;
}

/**
 * Looks for motifs that meet the constraints as well as possible. Pauses after every try, so the caller can
 * report progress or give up by not asking for the next one.
 */
export function* optimizeSteps(
  design: Design,
  constraints: readonly Constraint[],
): Generator<OptimizeProgress, Result<Optimized, OptimizeError>, void> {
  const objective = createObjective(design, constraints);
  if (!objective.ok) return objective;
  const { start, totalAt, resultAt } = objective.value;

  let tried = 0;
  let best = Number.POSITIVE_INFINITY;
  let accepted = start;
  const search = powell(start, PRECISION);
  let step = search.next();
  while (!step.done) {
    const total = totalAt(step.value);
    if (total !== REFUSED) accepted = step.value;
    if (total < best) best = total;
    tried += 1;
    yield { tried, best };
    step = search.next(total);
  }
  // The last try that wasn't refused, as in the legacy app. The search itself returns the middle of its last
  // interval, less than 0.0005 away in all recorded runs, but it hasn't tried that and it might be refused.
  return ok(defined(resultAt(accepted), 'accepted motifs'));
}

/** Runs the whole search at once. */
export function optimize(
  design: Design,
  constraints: readonly Constraint[],
): Result<Optimized, OptimizeError> {
  const steps = optimizeSteps(design, constraints);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
