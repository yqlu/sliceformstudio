import type { Degrees } from '../brand.ts';
import { add } from '../geometry/vector.ts';
import { deepestDepth, polar, strandPerEdge } from './aroundPolygon.ts';
import { rosetteReach } from './rosette.ts';
import type { StrandSpec } from './strand.ts';

/**
 * A rosette in a smaller polygon, whose edges face the tile's corners. Strands leave the tile's edges at
 * `angle` and enter the smaller polygon where they cross the bisectors of those corners.
 *
 * Some angles within the slider's range can't be drawn, such as 45 degrees on a square. They give no strands.
 */
export function extendedRosetteStrands(sides: number, angle: Degrees, depth: number): readonly StrandSpec[] {
  const halfTurn = Math.PI / sides;
  const heading = (angle / 180) * Math.PI - halfTurn;
  const halfCorner = (Math.PI * (sides - 2)) / (2 * sides);
  const entry = polar(((1 / 2) * Math.sin(halfCorner)) / Math.sin(Math.PI / 2 - heading), halfTurn + heading);
  const { first, second } = rosetteReach(sides, heading);
  // The edge length of the smaller polygon. The two sines are equal, but leaving them out can change the
  // last bit, and with it the depth.
  const size = ((first * Math.sin(halfCorner)) / Math.sin(Math.PI / 2 + halfTurn)) * 2;
  const points = [
    add(entry, polar(first * size, heading + halfTurn)),
    add(entry, polar(second.radius * size, second.angle + halfTurn)),
  ] as const;
  return strandPerEdge(sides, Math.min(depth, deepestDepth(sides, points)), points);
}
