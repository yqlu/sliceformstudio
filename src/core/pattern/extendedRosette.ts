import type { Degrees } from '../brand.ts';
import { toRadians } from '../geometry/numeric.ts';
import { add } from '../geometry/vector.ts';
import type { StrandSpec } from '../model/tile.ts';
import { polar, strandPerEdge } from './aroundPolygon.ts';
import { depthLimit } from './depthLimit.ts';
import { rosetteReach } from './rosette.ts';

/**
 * A rosette in a smaller polygon, whose edges face the tile's corners. Strands leave the tile's edges at
 * `angle` and enter the smaller polygon where they cross the bisectors of those corners.
 *
 * Some angles within the slider's range can't be drawn, such as 45 degrees on a square. They give no strands. On a triangle,
 * strands return to the edge that they start from, as in the legacy app.
 */
export function extendedRosetteStrands(sides: number, angle: Degrees, depth: number): readonly StrandSpec[] {
  const halfTurn = Math.PI / sides;
  const heading = toRadians(angle) - halfTurn;
  const halfCorner = (Math.PI * (sides - 2)) / (2 * sides);
  const entry = polar(((1 / 2) * Math.sin(halfCorner)) / Math.sin(Math.PI / 2 - heading), halfTurn + heading);
  const { first, second } = rosetteReach(sides, heading);
  // The edge length of the smaller polygon.
  const size = 2 * first;
  const points = [
    add(entry, polar(first * size, heading + halfTurn)),
    add(entry, polar(second.radius * size, second.angle + halfTurn)),
  ] as const;
  // The heading in a rosette that is entered at angle - 180 / sides, in a polygon turned by 180 / sides.
  const limit = depthLimit('extendedRosette', sides, 90 + (3 * 180) / sides - angle, points[1]);
  return strandPerEdge(sides, Math.min(depth, limit), points);
}
