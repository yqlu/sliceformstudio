import { defined } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { samePlace } from '../geometry/vector.ts';
import { APART } from '../tolerances.ts';
import type { Crossings, Stop } from './crossings.ts';
import { crossesBetween, entryOf, type Path, strandOf } from './path.ts';

/** For each strip, whether it goes over at its first crossing, as far as that is decided. */
type StartsOver = readonly (boolean | undefined)[];

interface Levels {
  readonly over: boolean;
  readonly under: boolean;
}

/** A strip takes turns between over and under. Neither if it isn't decided yet. */
function levelsAt({ strip, position, onBothLevels }: Stop, startsOver: StartsOver): Levels {
  const starts = startsOver[strip];
  if (starts === undefined) return { over: false, under: false };
  const over = starts === (position % 2 === 0);
  return { over: over || onBothLevels, under: !over || onBothLevels };
}

export interface OverUnder {
  /** The strips in the order in which they were decided. */
  readonly order: readonly number[];
  readonly startsOver: readonly boolean[];
}

/**
 * Decides over and under for all strips, one after the other. The next one is the first that crosses one that was
 * decided before, and it goes by what it crosses. If there is none, the first one that is left goes over at its
 * leading stop. So strips only end up on the same level if they can't take turns. A strip that contradicts itself
 * goes under at its leading stop.
 */
export function decideOverUnder(paths: readonly Path[], crossings: Crossings): OverUnder {
  const startsOver: (boolean | undefined)[] = paths.map(() => undefined);
  const order: number[] = [];
  let waiting = paths.map((path, strip) => {
    const leadsOnFirst = isLeadingOnFirstLevel(path);
    const across = (leading: boolean) =>
      defined(crossings.stops[strip], 'stops')
        .filter(({ position }) => ((position % 2 === 0) === leadsOnFirst) === leading)
        .flatMap((stop) => crossings.across(stop));
    return { strip, leadsOnFirst, acrossLeading: across(true), acrossOthers: across(false) };
  });

  const levelsOf = (stops: readonly Stop[]): Levels => {
    const all = stops.map((stop) => levelsAt(stop, startsOver));
    return { over: all.some(({ over }) => over), under: all.some(({ under }) => under) };
  };
  const decisionFor = ({ acrossLeading, acrossOthers }: (typeof waiting)[number]): Decision =>
    decideLevel(levelsOf(acrossLeading), levelsOf(acrossOthers));
  while (waiting.length > 0) {
    const next = waiting.find((strip) => decisionFor(strip) !== 'undecided') ?? defined(waiting[0], 'strip');
    const decision = decisionFor(next);
    startsOver[next.strip] = next.leadsOnFirst === (decision === 'over' || decision === 'undecided');
    order.push(next.strip);
    waiting = waiting.filter((strip) => strip !== next);
  }
  return { order, startsOver: startsOver.map((starts) => defined(starts, 'decision')) };
}

export type Decision = 'over' | 'under' | 'contradiction' | 'undecided';

/**
 * Which level a strip is on at its leading stop, by the levels of those that it crosses there, or an even number of
 * crossings further on, and at its other stops.
 */
export function decideLevel(acrossLeading: Levels, acrossOthers: Levels): Decision {
  if (acrossLeading.over && acrossLeading.under) return 'contradiction';
  if (acrossLeading.over) return 'under';
  if (acrossLeading.under || acrossOthers.over) return 'over';
  return acrossOthers.under ? 'under' : 'undecided';
}

/**
 * Whether the leading stop of a strip is on the same level as its first crossing.
 *
 * On an open strip it is the start, which can be a plain end. On a closed one it is the crossing where the second
 * strand of its path begins, or else the last one before that. If a strip can go either way, it goes over there, so
 * another choice would turn existing designs upside down.
 */
function isLeadingOnFirstLevel({ steps, closed }: Path): boolean {
  const [first, last] = [defined(steps[0], 'first strand'), defined(steps.at(-1), 'last strand')];
  if (!closed) return entryOf(first).crosses;
  const crossingsBefore = strandOf(first).crossings.length + Number(crossesBetween(last, first));
  const crossesAtSecond = crossesBetween(first, steps[1] ?? first);
  return (crossingsBefore - (crossesAtSecond ? 0 : 1)) % 2 === 0;
}

/**
 * The places where strips cross that are on the same level there, so that the paper can't be put together. Each
 * place once, as a point of the group.
 */
export function findConflicts(
  crossings: Crossings,
  startsOver: readonly boolean[],
): readonly Point<'group'>[] {
  const conflicts: Point<'group'>[] = [];
  const done = new Set<Stop>();
  for (const stop of crossings.stops.flat()) {
    done.add(stop);
    const levels = levelsAt(stop, startsOver);
    const clashes = crossings.across(stop).some((other) => {
      const { over, under } = levelsAt(other, startsOver);
      return !done.has(other) && ((levels.over && over) || (levels.under && under));
    });
    const [place] = stop.points;
    if (clashes && place && !conflicts.some((at) => samePlace(at, place.at, APART))) conflicts.push(place.at);
  }
  return conflicts;
}
