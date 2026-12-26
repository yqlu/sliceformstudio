import { contains } from '../../../core/geometry/polygon.ts';
import { distanceToSegment } from '../../../core/geometry/segment.ts';
import { apply, invert, type Point } from '../../../core/geometry/space.ts';
import { distance } from '../../../core/geometry/vector.ts';
import { shapeVertices } from '../../../core/model/shape.ts';
import { isDrawn } from '../../../core/model/tile.ts';
import type { SegmentRef } from '../../../core/optimize/constraint.ts';
import { nearestLine } from '../../../core/optimize/lines.ts';
import { segmentsOf } from '../../../core/pattern/strand.ts';
import { strandsIn } from '../../../core/pattern/strandsIn.ts';
import { isInCrop } from '../../adjusting/inCrop.ts';
import type { Scene, SceneTile } from '../scene.ts';

/**
 * The nearest line within reach. The tile under the point comes first, and hides what lies under it. 'inferred' if that line
 * only continues others, so it can't be changed by itself.
 */
export function lineUnder(
  { index, tiles }: Scene,
  at: Point<'canvas'>,
  reach: number,
): SegmentRef | 'inferred' | null {
  const near = tiles.filter(
    ({ middle, radius, placed: { group } }) => distance(middle, at) <= radius + reach && isInCrop(group, at),
  );
  const under = near.findLastIndex(({ placed, toCanvas }) =>
    contains(shapeVertices(placed.def.shape), apply(invert(toCanvas), at)),
  );
  const top = near[under];
  const lineIn = ({
    placed,
    toCanvas,
  }: SceneTile): { readonly line: SegmentRef | 'inferred'; readonly far: number } | null => {
    const point = apply(invert(toCanvas), at);
    const { id, def } = placed;
    if (isDrawn(def)) {
      const found = nearestLine(def, point, reach);
      if (!found) return null;
      const { strand, from, to } = found.line;
      return { line: { strand: { tile: id, strand }, from, to }, far: found.far };
    }
    const pieces = strandsIn(index)
      .of(id)
      .strands.flatMap(({ vertices }) => segmentsOf(vertices));
    const far = Math.min(...pieces.map((piece) => distanceToSegment(point, piece)));
    return far < reach ? { line: 'inferred', far } : null;
  };
  const here = top && lineIn(top);
  if (here) return here.line;
  const others = near.slice(under + 1).flatMap((tile) => lineIn(tile) ?? []);
  const nearest = Math.min(...others.map(({ far }) => far));
  return others.find(({ far }) => far === nearest)?.line ?? null;
}
