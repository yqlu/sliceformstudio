import { defined } from '../brand.ts';
import type { Strand, StrandEnd } from '../pattern/strand.ts';
import type { TileStrands } from './tileStrands.ts';

/** One strand of a strip, and which way the strip runs through it. */
export interface Step {
  readonly tile: TileStrands;
  readonly strand: number;
  /** The strip enters at the strand's end and leaves at its start. */
  readonly reversed: boolean;
}

/** The strands of a strip, in order. The last one of a closed path leads into the first. */
export interface Path {
  readonly steps: readonly Step[];
  readonly closed: boolean;
}

export const strandOf = ({ tile, strand }: Step): Strand => defined(tile.strands[strand], 'strand');
export const entryOf = (step: Step): StrandEnd => (step.reversed ? strandOf(step).end : strandOf(step).start);
export const exitOf = (step: Step): StrandEnd => (step.reversed ? strandOf(step).start : strandOf(step).end);
export const turnedRound = (step: Step): Step => ({ ...step, reversed: !step.reversed });

/** Where a strip goes from one strand into the next. */
export interface Joint {
  /**
   * Whether it crosses another strip there. The tiles on either side of an edge can disagree, if one has two
   * strands at a spot where the other has one.
   */
  readonly crossesOnLeaving: boolean;
  readonly crossesOnEntering: boolean;
}

export function jointBetween(from: Step, to: Step): Joint {
  const exit = exitOf(from);
  const entry = entryOf(to);
  // Two strands without a partner across the edge meet at the same spot in one tile. The strip runs from one
  // into the other there, so they don't cross.
  const bounces = from.tile === to.tile && exit.edge === entry.edge;
  return {
    crossesOnLeaving: exit.crosses && !bounces,
    crossesOnEntering: entry.crosses && !bounces,
  };
}
