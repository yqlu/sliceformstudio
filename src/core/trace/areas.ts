import { defined } from '../brand.ts';
import { isFilled, signedArea } from '../geometry/polygon.ts';
import { intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { add, cross, distance, norm, scale, subtract } from '../geometry/vector.ts';
import { BORDER, SAME } from '../tolerances.ts';
import { subtract as cutOut, type Polyline, type Region, widen } from './clipper.ts';

type At = Point<'group'>;

export interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface Area {
  readonly outline: Polyline;
  readonly box: Box;
}

/** px. Strips aren't nearly as wide as this. */
const FARTHEST = 1e4;

/** All that is nearer to the second point than to the first one, as far as a drawing goes. */
export function halfPlane(from: At, to: At): Polyline {
  const along = scale(subtract(to, from), 1 / distance(from, to));
  const across = { x: -along.y, y: along.x };
  const middle = scale(add(from, to), 0.5);
  const at = (far: number, aside: number): At => add(middle, add(scale(along, far), scale(across, aside)));
  return [at(0, -FARTHEST), at(FARTHEST, -FARTHEST), at(FARTHEST, FARTHEST), at(0, FARTHEST)];
}

/** Without points that add nothing, and without polygons that nobody can see. */
export const cleaned = (region: Region): Region =>
  region.map(withoutDetours).filter((polygon) => polygon.length > 2 && isVisible(polygon));

/** What is left of an outline, cleaned. */
export function without(outline: Region, cut: Region): Region {
  const left = cutOut(outline, cut);
  // Where areas that are cut out share a border, a line with no paper on either side can stay behind.
  const alone = left.flatMap((polygon) =>
    linesAround(polygon).filter(([from, to]) => {
      const long = distance(from, to);
      if (long < SAME.place) return false;
      const aside = scale({ x: from.y - to.y, y: to.x - from.x }, SAME.place / long);
      const middle = scale(add(from, to), 0.5);
      return !isFilled(left, add(middle, aside)) && !isFilled(left, subtract(middle, aside));
    }),
  );
  return cleaned(alone.length > 0 ? cutOut(left, widen(alone, SAME.place)) : left);
}

function withoutDetours(points: Polyline): Polyline {
  const left: At[] = [];
  const isLost = (at: At | undefined, before: At | undefined, after: At | undefined): boolean =>
    at !== undefined &&
    after !== undefined &&
    (distance(at, after) < SAME.place || isOnTheWay(at, before, after));
  for (const { x, y } of points) {
    while (isLost(left.at(-1), left.at(-2), { x, y })) left.pop();
    left.push({ x, y });
  }
  // The same where the end meets the start.
  while (left.length > 2) {
    if (isLost(left.at(-1), left.at(-2), left[0])) left.pop();
    else if (isOnTheWay(defined(left[0], 'point'), left.at(-1), left[1])) left.shift();
    else break;
  }
  return left;
}

const isVisible = (polygon: Polyline): boolean => Math.abs(signedArea(polygon)) > BORDER.visible;

const linesAround = (polygon: Polyline) =>
  polygon.map((from, i) => [from, defined(polygon[(i + 1) % polygon.length], 'point')] as const);

export function crossesItself(outline: Polyline): boolean {
  const lines = linesAround(outline);
  return lines.some((line, i) =>
    lines.slice(i + 2, i === 0 ? -1 : undefined).some((other) => intersect(line, other)?.kind === 'crossing'),
  );
}

export function boxAround(points: Polyline): Box {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom };
}

export const touch = (one: Box, other: Box): boolean =>
  one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom;

export const areaOf = (outline: Polyline): Area => ({ outline, box: boxAround(outline) });

/** Whether the borders of two areas cross or touch anywhere but at some corners. */
export const overlap = (one: Area, other: Area, corners: Polyline): boolean =>
  touch(one.box, other.box) &&
  linesAround(one.outline).some((line) =>
    linesAround(other.outline).some((also) => {
      const place = intersect(line, also);
      if (!place || Math.min(place.t, place.u) < 0 || Math.max(place.t, place.u) > 1) return false;
      return corners.every((corner) => distance(corner, place.point) > SAME.place);
    }),
  );

/** On a straight line between two points, or at the far end of a way there and back. */
function isOnTheWay(at: At, before: At | undefined, after: At | undefined): boolean {
  if (!before || !after) return false;
  const way = subtract(after, before);
  const long = norm(way);
  return long < SAME.place || Math.abs(cross(way, subtract(at, before))) < SAME.place * long;
}
