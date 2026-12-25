import { edgeIndex } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { dot, subtract } from '../geometry/vector.ts';
import type { StrandSpec } from './strand.ts';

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

/**
 * The depth at which a strand with these two corners and its mirror image still meet, which takes a heading
 * of at least depth * 180 / sides degrees after the first corner.
 *
 * At the default angles the exact result is a whole number, so rounding noise decides whether the floor is
 * that number or one less. Saved designs depend on it, so keep the order of the operations. Even then,
 * browsers can disagree, because the last bit of Math.sin and Math.cos is up to them.
 */
export function deepestDepth(
  sides: number,
  [first, second]: readonly [Point<'edge'>, Point<'edge'>],
): number {
  const leg = subtract(second, first);
  // Negative when the second corner lies behind the start of the strand, as seen along the leg.
  const ahead = 1 + dot(first, leg) / dot(leg, leg);
  const heading = Math.atan2(leg.y * ahead, leg.x * ahead);
  return Math.floor((heading * sides) / Math.PI);
}
