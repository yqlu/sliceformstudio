import { ok, type Result } from '../brand.ts';
import type { Design } from '../model/design.ts';
import type { Constraint } from './constraint.ts';
import { createObjective, type Optimized, type OptimizeError } from './objective.ts';
import { powell, type Vector } from './search.ts';

/** The search ends when a round gains less than this, and looks 10 times closer along each direction. */
export const PRECISION = 0.001;
/** Constraints are measured on rounded coordinates, so a gain below this can be chance. */
const NOISE = 1e-5;
/** Most runs need fewer than 200 tries. This many take a few seconds on a large tile. */
const MAX_TRIES = 2000;

export interface OptimizeProgress {
  /** How many sets of motifs have been tried. */
  readonly tried: number;
  /** The total of the best motifs so far, which are the design's own at first. */
  readonly best: number;
}

/**
 * Looks for motifs that meet the constraints as well as possible. Pauses after every try, so the caller can
 * report progress or give up by not asking for the next one.
 *
 * Returns the best motifs that were tried. No motifs, if none of them brought the design closer to its
 * constraints: only moving strands further apart or away from the tile's edge isn't what the user asked for.
 */
export function* optimizeSteps(
  design: Design,
  constraints: readonly Constraint[],
  maxTries = MAX_TRIES,
): Generator<OptimizeProgress, Result<Optimized, OptimizeError>, void> {
  const objective = createObjective(design, constraints);
  if (!objective.ok) return objective;
  const { start, scoreAt, resultAt } = objective.value;

  const before = scoreAt(start);
  let best: { readonly at: Vector | null; readonly total: number } = { at: null, total: before.total };
  let tried = 0;
  let previous: number;
  // A search can get stuck because its directions have become too much alike. Starting again from the best
  // motifs, with fresh directions, then goes on, and otherwise it takes only a few more tries.
  do {
    previous = best.total;
    const search = powell(best.at ?? start, PRECISION);
    let step = search.next();
    while (!step.done && tried < maxTries) {
      const { misfit, total } = scoreAt(step.value);
      if (misfit < before.misfit - NOISE && total < best.total) best = { at: step.value, total };
      tried += 1;
      yield { tried, best: best.total };
      step = search.next(total);
    }
  } while (best.total < previous - PRECISION && tried < maxTries);
  return ok((best.at && resultAt(best.at)) ?? { motifs: [], constraints });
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
