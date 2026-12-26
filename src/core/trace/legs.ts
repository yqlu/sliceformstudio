import { defined, type TileId } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { add, samePlace, scale } from '../geometry/vector.ts';
import { APART } from '../tolerances.ts';
import type { Crossings, Stop } from './crossings.ts';
import type { Places } from './meetings.ts';
import { type Section, type StripPoint, splitAtJumps } from './sections.ts';
import type { Mark } from './wavefront.ts';

type At = Point<'group'>;

/** The middle line of a strip from one crossing to the next one, or between a crossing and an end. */
export interface Leg {
  /** Of its plane. Strips in others can lie on it, but don't meet it. */
  readonly places: Places;
  readonly line: readonly Mark[];
  /** Where it crosses another strip. null if it ends in the open there. */
  readonly start: Stop | null;
  readonly end: Stop | null;
  /**
   * What a strip has behind its last crossing. If the strip that it crosses there has nothing but loose ends itself, they hold
   * nothing together, and what leads there is loose as well.
   */
  readonly isLoose: boolean;
}

interface Stretch {
  places: Places;
  points: readonly At[];
  start: Stop | null;
  end: Stop | null;
  isLoop: boolean;
}

/** The legs of each strip, in its direction. `isNonPlanar` says whether a strip jumps at a point. */
export function legsOf(
  strips: readonly { readonly sections: readonly Section[]; readonly closed: boolean }[],
  crossings: Crossings,
  placesAt: (tile: TileId) => Places,
  isNonPlanar: (point: StripPoint) => boolean,
): readonly (readonly Leg[])[] {
  // Strips that cross at an edge between tiles can have slightly different points there.
  const middles = new Map<Stop, At>();
  const stopAt = (point: StripPoint) => (isNonPlanar(point) ? undefined : crossings.at(point));
  const placeOf = (point: StripPoint): At => {
    const stop = stopAt(point);
    if (!stop) return point.at;
    const points = [stop, ...crossings.across(stop)].flatMap((one) => one.points.map(({ at }) => at));
    const middle = middles.get(stop) ?? scale(points.reduce(add), 1 / points.length);
    middles.set(stop, middle);
    return middle;
  };
  const crossingAt = (point: StripPoint): Stop | null => {
    const stop = stopAt(point);
    return stop && crossings.across(stop).length > 0 ? stop : null;
  };
  /** Whether nothing is there after all, so that the strip only goes on. */
  const leadsOn = (point: StripPoint) => !isNonPlanar(point) && !crossingAt(point);

  const stretches = strips.map(({ sections, closed }) => {
    const all: Stretch[] = [];
    let last: StripPoint | undefined;
    for (const part of sections.flatMap((section) => splitAtJumps(section, isNonPlanar))) {
      const [first, end] = [defined(part[0], 'first point'), defined(part.at(-1), 'last point')];
      const own = {
        places: placesAt(tileOf(part)),
        points: part.map(placeOf),
        start: crossingAt(first),
        end: crossingAt(end),
        isLoop: false,
      };
      const before = last && leadsOn(last) ? all.pop() : undefined;
      all.push(before ? { ...own, points: [...before.points, ...own.points], start: before.start } : own);
      last = end;
    }
    return closed && last && leadsOn(last) ? closedUp(all) : all;
  });

  const legs = stretches.map((ofStrip) =>
    ofStrip.flatMap(({ places, points, start, end, isLoop }) => {
      const line = places.along(points);
      return line.length > 1
        ? [{ places, line, start, end, isHeld: isLoop || (start !== null && end !== null) }]
        : [];
    }),
  );
  let held = new Set(legs.flat().filter(({ isHeld }) => isHeld));
  for (;;) {
    const ends = new Map<Mark | undefined, number>();
    for (const at of [...held].flatMap(({ line }) => [line[0], line.at(-1)]))
      ends.set(at, (ends.get(at) ?? 0) + 1);
    const left = [...held].filter(({ line }) => [line[0], line.at(-1)].every((at) => ends.get(at) !== 1));
    if (left.length === held.size) break;
    held = new Set(left);
  }
  return legs.map((ofStrip) => ofStrip.map((leg): Leg => ({ ...leg, isLoose: !held.has(leg) })));
}

/** All of a stretch is in one plane, so any of its tiles tells which one. */
const tileOf = (points: readonly StripPoint[]): TileId =>
  defined(points.flatMap((point) => ('tile' in point ? [point.tile.placed.id] : []))[0], 'tile of a strip');

/** The last stretch of a closed strip goes on in its first one. */
function closedUp(all: readonly Stretch[]): readonly Stretch[] {
  const [first, last] = [defined(all[0], 'first stretch'), defined(all.at(-1), 'last stretch')];
  if (first !== last) {
    return [{ ...first, points: [...last.points, ...first.points], start: last.start }, ...all.slice(1, -1)];
  }
  const [start, end] = [defined(first.points[0], 'start'), defined(first.points.at(-1), 'end')];
  const around = samePlace(start, end, APART) ? first.points.slice(0, -1) : first.points;
  return [{ ...first, points: [...around, start], isLoop: true }];
}
