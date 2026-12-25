import { intersect } from '../geometry/segment.ts';
import type { Point, Space } from '../geometry/space.ts';
import { cross, direction, distance, dot, type Line, midpoint, norm, subtract } from '../geometry/vector.ts';

/**
 * Degrees, 0 to 90. For exactly parallel vectors rounding can push the cosine past 1, and then the result is
 * NaN. As in the legacy app, a search that starts there ends at once.
 */
const acuteAngle = <S extends Space>(a: Point<S>, b: Point<S>): number =>
  (Math.acos(Math.abs(dot(a, b) / (norm(a) * norm(b)))) * 180) / Math.PI;

export const angleBetweenLines = <S extends Space>(a: Line<S>, b: Line<S>): number =>
  acuteAngle(direction(a), direction(b));

/** Degrees from the horizontal, 0 to 90, so a slope of +30 and one of -30 are the same. */
export const gradient = (line: Line<'canvas'>): number => acuteAngle(direction(line), { x: 1, y: 0 });

/** px */
export const lengthOf = <S extends Space>([from, to]: Line<S>): number => distance(from, to);

/**
 * How far the four ends are from one line, added up, in px. The line runs along one of the segments or, when
 * both may move, through the middle of each.
 */
export function collinearity<S extends Space>(
  first: Line<S>,
  second: Line<S>,
  target: 'first' | 'second' | 'midpoints',
): number {
  const line: Line<S> =
    target === 'midpoints' ? [midpoint(first), midpoint(second)] : target === 'first' ? first : second;
  const along = direction(line);
  const size = norm(along);
  return [...first, ...second].reduce((sum, p) => {
    const offset = subtract(p, line[0]);
    return sum + (size === 0 ? norm(offset) : Math.abs(cross(along, offset)) / size);
  }, 0);
}

/** What Bisect scores when the segments don't reach each other. */
export const NOT_CROSSING = 1e10;

/**
 * How far the crossing is from the middle of each segment, added up, in px. null when the segments are
 * parallel, or meet within 1% of an end of one of them.
 */
export function bisection<S extends Space>(first: Line<S>, second: Line<S>): number | null {
  if (cross(direction(first), direction(second)) === 0) return null;
  const meeting = intersect(first, second);
  if (!meeting) return NOT_CROSSING;
  if (meeting.kind === 'touching') return null;
  return Math.abs(meeting.t - 0.5) * lengthOf(first) + Math.abs(meeting.u - 0.5) * lengthOf(second);
}
