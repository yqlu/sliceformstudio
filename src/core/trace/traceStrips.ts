import { cutStrandIndex, defined, stripIndex } from '../brand.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { StrandFollower } from './followStrand.ts';
import { nonPlanarTest } from './nonPlanar.ts';
import { decideLevels, Levels, stopsByParity } from './overUnder.ts';
import { entryOf, exitOf, type Path } from './path.ts';
import { sectionsOfPath } from './sections.ts';
import type { Strip, StripLengths } from './strip.ts';
import { lengthsOfPath } from './stripLengths.ts';
import type { TileStrands } from './tileStrands.ts';

/** A strip and what the legacy app calls its direction. */
export interface TracedStrip {
  readonly strip: Strip;
  /**
   * Whether it goes over at the first point of its first section. null if its crossings contradict each
   * other. Such a strip is drawn as if it went under there, and later strips don't take it into account.
   */
  readonly firstOver: boolean | null;
}

/**
 * Traces every strip of a group. They are numbered in the order in which over and under are decided. That is
 * the order of the first strand that has no strip yet, except that a strip waits if it crosses nothing that
 * was decided before. If all of them wait, the first one starts over.
 */
export function traceStrips(
  index: DesignIndex,
  tiles: readonly TileStrands[],
  extension: number,
): readonly TracedStrip[] {
  const follower = new StrandFollower(index, tiles);
  const isNonPlanar = nonPlanarTest(index);
  const levels = new Levels();
  const strips: TracedStrip[] = [];

  let left = tiles.flatMap((tile) => tile.strands.map((_, strand) => ({ tile, strand })));
  const tryStrand = ({ tile, strand }: (typeof left)[number], strict: boolean): boolean => {
    const path = follower.pathThrough(tile, strand);
    const { sections, firstCrossing } = sectionsOfPath(path);
    const decision = decideLevels(stopsByParity(sections, path.closed, isNonPlanar), levels, strict);
    if (decision.kind === 'undecided') return false;
    const firstOver = decision.kind === 'decided' ? decision.firstOver : null;
    const startsOver = (firstOver ?? false) === (firstCrossing % 2 === 0);
    strips.push({ strip: toStrip(path, strips.length, startsOver, extension), firstOver });
    follower.claim(path);
    return true;
  };
  while (left.length > 0) {
    if (!left.some((strand) => tryStrand(strand, true))) tryStrand(defined(left[0], 'strand'), false);
    left = left.filter(({ tile, strand }) => !follower.isClaimed(tile, strand));
  }
  return strips;
}

function toStrip(path: Path, position: number, startsOver: boolean, extension: number): Strip {
  const { steps, closed } = path;
  const extended = {
    start: !closed && entryOf(defined(steps[0], 'first strand')).crosses,
    end: !closed && exitOf(defined(steps.at(-1), 'last strand')).crosses,
  };
  return {
    index: stripIndex(position),
    path: steps.map(({ tile, strand, reversed }) => ({
      strand: { tile: tile.placed.id, strand: cutStrandIndex(strand) },
      reversed,
    })),
    closed,
    startsOver,
    extended,
    lengths: extendLengths(lengthsOfPath(path), extended, extension * EDGE_UNIT),
  };
}

/** Only ends at a crossing are extended, so there is a slit between an extension and the rest of the strip. */
function extendLengths(lengths: StripLengths, extended: Strip['extended'], extension: number): StripLengths {
  return lengths.map((segment, i) => [
    ...(extended.start && i === 0 ? [extension] : []),
    ...segment,
    ...(extended.end && i === lengths.length - 1 ? [extension] : []),
  ]);
}
