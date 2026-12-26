import type { GroupId } from '../brand.ts';
import { polygonAround, withoutFlatCorners } from '../geometry/hull.ts';
import { polygonEdges, vertexMean } from '../geometry/polygon.ts';
import { distanceToSegment } from '../geometry/segment.ts';
import { apply, type Point } from '../geometry/space.ts';
import { cross, direction, distance, type Line, norm, subtract } from '../geometry/vector.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { shapeVertices } from '../model/shape.ts';
import { APART } from '../tolerances.ts';

/**
 * What somebody has picked for the crop of a group so far: the corners of a convex polygon or, as long as there is no area, the
 * two ends of a line, a single point, or nothing. Whatever lies between others is left out.
 */
export type Picked = readonly Point<'group'>[];

export const hasArea = (picked: Picked): boolean => picked.length > 2;

/** What is left of some points if only their outline counts. */
export function outlineOf(points: Picked): Picked {
  const polygon = polygonAround(points);
  const corners = polygon && withoutFlatCorners(polygon, APART);
  if (corners && corners.length > 0) return corners;
  const [first] = points;
  if (!first) return [];
  const farthestFrom = (from: Point<'group'>) =>
    points.reduce((farthest, at) => (distance(at, from) > distance(farthest, from) ? at : farthest));
  const end = farthestFrom(first);
  const other = farthestFrom(end);
  return distance(end, other) < APART ? [end] : [end, other];
}

/** With one more point. null if that would change nothing, because it is on the outline or inside. */
export function withPoint(picked: Picked, at: Point<'group'>): Picked | null {
  return isWithin(picked, at) ? null : outlineOf([...picked, at]);
}

/** Without one of its corners. A triangle becomes a line. */
export const withoutCorner = (picked: Picked, corner: Point<'group'>): Picked =>
  outlineOf(picked.filter((other) => other !== corner));

/**
 * With one of its corners somewhere else. If that is inside of the others, the corner is gone. null if nothing changes, or if a
 * crop would lose all of its area.
 */
export function withMoved(picked: Picked, corner: Point<'group'>, to: Point<'group'>): Picked | null {
  const moved = outlineOf(picked.map((other) => (other === corner ? to : other)));
  return isSamePicked(moved, picked) || (hasArea(picked) && !hasArea(moved)) ? null : moved;
}

/** Around the centers of all tiles, so that it goes through those of the outermost. null if they are on one line. */
export function throughOuterCenters(index: DesignIndex, group: GroupId): Picked | null {
  const centers = index
    .tiles(group)
    .map(({ def, toGroup }) => apply(toGroup, vertexMean(shapeVertices(def.shape))));
  const picked = outlineOf(centers);
  return hasArea(picked) ? picked : null;
}

/** Whichever corner is listed first. */
export const isSamePicked = (a: Picked, b: Picked): boolean =>
  a.length === b.length && a.every((corner) => b.some((other) => distance(corner, other) < APART));

/** Whether a point is no further than a pixel outside. */
function isWithin(picked: Picked, at: Point<'group'>): boolean {
  if (hasArea(picked)) return polygonEdges(picked).every((side) => heightOver(side, at) > -APART);
  const [end, other] = picked;
  if (!end) return false;
  return (other ? distanceToSegment(at, [end, other]) : distance(at, end)) < APART;
}

/** px from a side of a polygon, positive on the inside. The corners of a crop go round against the clock on the screen. */
const heightOver = (side: Line<'group'>, at: Point<'group'>): number => {
  const along = direction(side);
  return cross(subtract(at, side[0]), along) / norm(along);
};
