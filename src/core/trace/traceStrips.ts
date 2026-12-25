import type { GroupId } from '../brand.ts';
import { cutStrandIndex, defined, stripIndex } from '../brand.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { followStrands } from './followStrand.ts';
import { nonPlanarTest } from './nonPlanar.ts';
import { decideLevels, Levels, stopsByParity } from './overUnder.ts';
import { pairStrandEnds } from './pairEnds.ts';
import { crossesBetween, entryOf, exitOf, type Path, strandOf } from './path.ts';
import { sectionsOfPath } from './sections.ts';
import type { Strip, StripLengths } from './strip.ts';
import { lengthsOfPath } from './stripLengths.ts';
import type { TileStrands } from './tileStrands.ts';

/**
 * Traces every strip of a group. They are numbered in the order in which over and under are decided. That is
 * the order of the first strand of each, except that a strip waits if it crosses nothing that was decided
 * before. If all of them wait, the first one starts over.
 */
export function traceStrips(
  index: DesignIndex,
  group: GroupId,
  tiles: readonly TileStrands[],
  extension: number,
): readonly Strip[] {
  const isNonPlanar = nonPlanarTest(index);
  const levels = new Levels();
  const strips: Strip[] = [];

  const waiting = followStrands(tiles, pairStrandEnds(index.joins(group), tiles)).map((path) => {
    const { even, odd } = stopsByParity(sectionsOfPath(path), path.closed, isNonPlanar);
    const decidesForFirst = isDecidedForFirstCrossing(path);
    const stops = path.closed && !decidesForFirst ? { even: odd, odd: even } : { even, odd };
    return { path, stops, decidesForFirst };
  });
  /** Whether the strip at this position could be decided. */
  const tryStrip = (position: number, strict: boolean): boolean => {
    const { path, stops, decidesForFirst } = defined(waiting[position], 'waiting strip');
    const decision = decideLevels(stops, levels, strict);
    if (decision.kind === 'undecided') return false;
    // Strips that contradict themselves are drawn as if they went under, and later ones don't look at them.
    const firstOver = decision.kind === 'decided' && decision.firstOver;
    strips.push(toStrip(path, strips.length, firstOver === decidesForFirst, extension));
    waiting.splice(position, 1);
    return true;
  };
  while (waiting.length > 0) {
    if (!waiting.some((_, position) => tryStrip(position, true))) tryStrip(0, false);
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
  const crossingsBefore = strandOf(first).crossings.length + Number(crossesBetween(last, first));
  const crossesAtSecond = crossesBetween(first, steps[1] ?? first);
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
