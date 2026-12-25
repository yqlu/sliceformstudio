import type { Degrees } from '../brand.ts';
import { deepestDepth, polar, strandPerEdge } from './aroundPolygon.ts';
import type { StrandSpec } from './strand.ts';

/** Leaves every edge at `angle`, then bends towards the bisector of the tile's corner. */
export function rosetteStrands(sides: number, angle: Degrees, depth: number): readonly StrandSpec[] {
  const heading = (angle / 180) * Math.PI;
  const { first, second } = rosetteReach(sides, heading);
  const points = [polar(first, heading), polar(second.radius, second.angle)] as const;
  return strandPerEdge(sides, Math.min(depth, deepestDepth(sides, points)), points);
}

/**
 * How far both corners are from the middle of the edge, in edge lengths. Both follow from a triangle on half
 * an edge. The first corner is on the line that leaves the end of the edge at a quarter of the tile's corner,
 * the second on the bisector of that corner.
 */
export function rosetteReach(sides: number, heading: number) {
  const quarterCorner = (Math.PI * (sides - 2)) / (4 * sides);
  const halfCorner = (Math.PI * (sides - 2)) / (2 * sides);
  return {
    first: ((1 / 2) * Math.sin(quarterCorner)) / Math.sin(Math.PI - quarterCorner - heading),
    second: {
      radius: ((1 / 2) * Math.sin(halfCorner)) / Math.sin(Math.PI / 2 - quarterCorner),
      angle: Math.PI / 2 - quarterCorner,
    },
  };
}
