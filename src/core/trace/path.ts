import type { TileId } from '../brand.ts';
import { defined } from '../brand.ts';
import { TOLERANCE } from '../geometry/numeric.ts';
import { type Strand, type StrandEnd, strandLengths } from '../pattern/strand.ts';
import type { Strip, StripLengths } from './strip.ts';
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
/** The lengths of its strand, in the direction of the strip. */
export function lengthsOfStep(step: Step): StripLengths {
  const lengths = strandLengths(strandOf(step));
  return step.reversed ? lengths.map((segment) => segment.toReversed()).reverse() : lengths;
}
export const turnedRound = (step: Step): Step => ({ ...step, reversed: !step.reversed });

/**
 * Whether a strip turns back at an edge into another strand of the same tile, because neither has a partner across
 * the edge.
 */
export const bouncesBetween = (from: Step, to: Step): boolean =>
  from.tile === to.tile && exitOf(from).edge === entryOf(to).edge;

/** Whether a strip crosses another one where it goes from one strand into the next. */
export function crossesBetween(from: Step, to: Step): boolean {
  // Two strands that a strip bounces between end at the same spot, but it runs from one into the other there.
  if (bouncesBetween(from, to)) return false;
  // Only one of the tiles knows about it if the other strip ends at the edge.
  return exitOf(from).crosses || entryOf(to).crosses;
}

type AtEnds = Strip['extended'];

/** Whether an open strip starts and ends at a crossing. */
export function crossesAtEnds({ steps, closed }: Path): AtEnds {
  const [first, last] = [defined(steps[0], 'first strand'), defined(steps.at(-1), 'last strand')];
  return { start: !closed && entryOf(first).crosses, end: !closed && exitOf(last).crosses };
}

/**
 * Which ends of a strip are extended: those of an open one that are at a crossing, or so close behind one that
 * its slit would be at the very end of the paper.
 */
export function extendedEnds(path: Path): AtEnds {
  const { steps, closed } = path;
  if (closed) return { start: false, end: false };
  const [first, last] = [defined(steps[0], 'first strand'), defined(steps.at(-1), 'last strand')];
  const crosses = crossesAtEnds(path);
  return {
    start: crosses.start || startsBehindCrossing(first),
    end: crosses.end || startsBehindCrossing(turnedRound(last)),
  };
}

function startsBehindCrossing(step: Step): boolean {
  let away = 0;
  for (const [length = 0, ...rest] of lengthsOfStep(step)) {
    away += length;
    if (away >= TOLERANCE.position) return false;
    // Only slits divide a segment. There can be a crease before the first one.
    if (rest.length > 0) return true;
  }
  return false;
}
