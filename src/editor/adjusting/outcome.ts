import type { Design } from '../../core/model/design.ts';
import type { BrokenTiles } from '../../core/optimize/adjust.ts';
import { DEFAULT_WEIGHTS } from '../../core/optimize/evaluate.ts';
import { isMet, offBy, wishesIn } from '../../core/optimize/relation.ts';
import { type Adjusting, lastRun, type Run } from '../store/adjusting.ts';

/** What there is to say about the list as a whole. */
export type Outcome =
  /** The next run has something to do, or nobody knows. */
  | { readonly kind: 'waiting' }
  /** None of the lines is there any more. */
  | { readonly kind: 'nothingLeft' }
  | {
      readonly kind: 'allMet' | 'othersMet' | 'closer' | 'nothingBetter' | 'contradiction';
      readonly run: Run;
    };

export function outcomeOf(design: Design, adjusting: Adjusting): Outcome {
  const { relations } = adjusting;
  const wishes = wishesIn(design, relations);
  if (wishes.length === 0) return { kind: 'nothingLeft' };
  const run = runOfList(design, adjusting);
  if (!run) return { kind: 'waiting' };
  const isAllMet = wishes.every(({ relation, wish }) => {
    const off = offBy(design, wish);
    return off.ok && isMet(relation.kind, off.value);
  });
  if (isAllMet) return { kind: wishes.length === relations.length ? 'allMet' : 'othersMet', run };
  if (run.result.isContradiction) return { kind: 'contradiction', run };
  return { kind: run.made === run.before ? 'nothingBetter' : 'closer', run };
}

/** The run that led to the lines as they are, if the list is still the same. */
export function runOfList(design: Design, adjusting: Adjusting): Run | null {
  const run = lastRun(adjusting, design);
  const isSameList = run?.relations === adjusting.relations && run.choices === adjusting.choices;
  return isSameList ? run : null;
}

export const isBroken = ({ emptied, leaving }: BrokenTiles): boolean =>
  emptied.length > 0 || leaving.length > 0;

/** Weights only matter for relations that contradict each other. Those that someone has changed stay in view. */
export const hasWeights = (design: Design, adjusting: Adjusting): boolean =>
  adjusting.relations.length > 1 &&
  (lastRun(adjusting, design)?.result.isContradiction === true ||
    adjusting.relations.some(({ kind, weight }) => weight !== DEFAULT_WEIGHTS[kind]));
