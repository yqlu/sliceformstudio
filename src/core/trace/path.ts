import type { TileId } from '../brand.ts';
import { defined } from '../brand.ts';
import type { Strand, StrandEnd } from '../pattern/strand.ts';
import type { Strip } from './strip.ts';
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

export const pathOf = ({ path, closed }: Strip, tiles: ReadonlyMap<TileId, TileStrands>): Path => ({
  steps: path.map(({ strand, reversed }) => ({
    tile: defined(tiles.get(strand.tile), 'tile'),
    strand: strand.strand,
    reversed,
  })),
  closed,
});

export const strandOf = ({ tile, strand }: Step): Strand => defined(tile.strands[strand], 'strand');
export const entryOf = (step: Step): StrandEnd => (step.reversed ? strandOf(step).end : strandOf(step).start);
export const exitOf = (step: Step): StrandEnd => (step.reversed ? strandOf(step).start : strandOf(step).end);
export const turnedRound = (step: Step): Step => ({ ...step, reversed: !step.reversed });

/** Whether a strip crosses another one where it goes from one strand into the next. */
export function crossesBetween(from: Step, to: Step): boolean {
  const exit = exitOf(from);
  const entry = entryOf(to);
  // Two strands without a partner across the edge meet at the same spot in one tile. The strip runs from one
  // into the other there, so they don't cross.
  const bounces = from.tile === to.tile && exit.edge === entry.edge;
  // Only one of the tiles knows about it if the other strip ends at the edge.
  return !bounces && (exit.crosses || entry.crosses);
}

/**
 * Which ends of a strip are extended: those of an open one that are at a crossing. So there is a slit between an
 * extension and the rest of the strip.
 */
export function extendedEnds({ steps, closed }: Path): Strip['extended'] {
  const [first, last] = [defined(steps[0], 'first strand'), defined(steps.at(-1), 'last strand')];
  return { start: !closed && entryOf(first).crosses, end: !closed && exitOf(last).crosses };
}
