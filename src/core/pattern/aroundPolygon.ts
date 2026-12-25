import { edgeIndex } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import type { StrandSpec } from '../model/tile.ts';

/**
 * The same strand from the middle of every edge to the middle of the edge `depth` further on, mirrored
 * halfway. None at all if there is no such edge: an angle can be too flat for a motif, and files can hold
 * a depth that is not a whole number.
 */
export function strandPerEdge(
  sides: number,
  depth: number,
  points: readonly Point<'edge'>[],
): readonly StrandSpec[] {
  if (!Number.isInteger(depth) || depth < 0) return [];
  return Array.from({ length: sides }, (_, i) => ({
    start: { edge: edgeIndex(i, sides), proportion: 0.5 },
    end: { edge: edgeIndex(i + depth, sides), proportion: 0.5 },
    path: { kind: 'edgeRelative', points, symmetry: 'mirrorExtend' },
  }));
}

export const polar = (radius: number, angle: number): Point<'edge'> => ({
  x: radius * Math.cos(angle),
  y: radius * Math.sin(angle),
});
