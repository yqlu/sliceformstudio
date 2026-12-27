import { sortedBy } from '../../core/geometry/numeric.ts';
import type { Point } from '../../core/geometry/space.ts';
import { distance, subtract } from '../../core/geometry/vector.ts';

type PlaceOf<T> = (item: T) => Point<'canvas'>;

export const nearestTo = <T>(all: readonly T[], placeOf: PlaceOf<T>, from: Point<'canvas'>): T | undefined =>
  sortedBy(all, (item) => distance(placeOf(item), from))[0];

/** The nearest one in a direction, as the screen shows it. */
export function nearestTowards<T>(
  all: readonly T[],
  placeOf: PlaceOf<T>,
  from: Point<'canvas'>,
  towards: Point<'canvas'>,
): T | undefined {
  const ahead = all.flatMap((item) => {
    const way = subtract(placeOf(item), from);
    const along = way.x * towards.x + way.y * towards.y;
    const aside = Math.abs(way.x * towards.y) + Math.abs(way.y * towards.x);
    return along > 1 && aside <= along ? [{ item, far: along + 2 * aside }] : [];
  });
  return sortedBy(ahead, ({ far }) => far)[0]?.item;
}
