import type { Degrees } from '../brand.ts';
import { toRadians } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';
import { add } from '../geometry/vector.ts';
import type { StrandSpec } from '../model/tile.ts';
import { polar, strandPerEdge } from './aroundPolygon.ts';

/**
 * Straight lines that leave every edge at `angle` and stop where they meet their mirror image. The depth is
 * lowered to what the angle allows.
 *
 * Constructions of the star and both rosettes: A. J. Lee, "Islamic star patterns", Muqarnas 4.
 */
export function starStrands(sides: number, angle: Degrees, depth: number): readonly StrandSpec[] {
  // The line starts on the inscribed circle, and this is where it meets that circle again.
  const radius = 1 / (2 * Math.tan(Math.PI / sides));
  const centre: Point<'edge'> = { x: 0, y: radius };
  const point = add(centre, polar(radius, toRadians(2 * angle - 90)));
  const deepest = Math.floor((angle * sides) / 180);
  return strandPerEdge(sides, Math.min(depth, deepest), [point]);
}
