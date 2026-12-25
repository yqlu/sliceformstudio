import { cutStrandIndex, defined, stripIndex } from '../brand.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { StrandFollower } from './followStrand.ts';
import { nonPlanarTest } from './nonPlanar.ts';
import { decideLevels, Levels, stopsByParity } from './overUnder.ts';
import { entryOf, exitOf, jointBetween, type Path, strandOf } from './path.ts';
import { sectionsOfPath } from './sections.ts';
import type { Strip, StripLengths } from './strip.ts';
import { lengthsOfPath } from './stripLengths.ts';
import type { TileStrands } from './tileStrands.ts';

/**
 * Traces every strip of a group. They are numbered in the order in which over and under are decided. That is
 * the order of the first strand that has no strip yet, except that a strip waits if it crosses nothing that
 * was decided before. If all of them wait, the first one starts over.
 */
export function traceStrips(
  index: DesignIndex,
  tiles: readonly TileStrands[],
  extension: number,
): readonly Strip[] {
  const follower = new StrandFollower(index, tiles);
  const isNonPlanar = nonPlanarTest(index);
  const levels = new Levels();
  const strips: Strip[] = [];

  let left = tiles.flatMap((tile) => tile.strands.map((_, strand) => ({ tile, strand })));
  const tryStrand = ({ tile, strand }: (typeof left)[number], strict: boolean): boolean => {
    const path = follower.pathThrough(tile, strand);
    const { even, odd } = stopsByParity(sectionsOfPath(path), path.closed, isNonPlanar);
    const decidesForFirst = isDecidedForFirstCrossing(path);
    const stops = path.closed && !decidesForFirst ? { even: odd, odd: even } : { even, odd };
    const decision = decideLevels(stops, levels, strict);
    if (decision.kind === 'undecided') return false;
    // Strips that contradict themselves are drawn as if they went under, and later ones don't look at them.
    const firstOver = decision.kind === 'decided' && decision.firstOver;
    strips.push(toStrip(path, strips.length, firstOver === decidesForFirst, extension));
    follower.claim(path);
    return true;
  };
  while (left.length > 0) {
    if (!left.some((strand) => tryStrand(strand, true))) tryStrand(defined(left[0], 'strand'), false);
    left = left.filter(({ tile, strand }) => !follower.isClaimed(tile, strand));
  }
  return strips;
}

/**
 * Over and under are decided for one stop, and the others follow from it. This tells whether it is on the same
 * level as the strip's first crossing.
 *
 * On an open strip it is the first stop, which can be a plain end. On a closed one it is the crossing where the
 * second strand of its path begins, or else the last one before that. If a strip can go either way, it goes over
 * there, so another choice would turn existing designs upside down.
 */
function isDecidedForFirstCrossing({ steps, closed }: Path): boolean {
  const [first, last] = [defined(steps[0], 'first strand'), defined(steps.at(-1), 'last strand')];
  if (!closed) return entryOf(first).crosses;
  const crossingsBefore =
    strandOf(first).crossings.length + Number(jointBetween(last, first).crossesOnEntering);
  const crossesAtSecond = jointBetween(first, steps[1] ?? first).crossesOnLeaving;
  return (crossingsBefore - (crossesAtSecond ? 0 : 1)) % 2 === 0;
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
