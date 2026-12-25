import { defined } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { samePlace, subtract } from '../geometry/vector.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { finishStrands, type PathEnd, type Strand, type StrandEnd } from './strand.ts';

/** 4 degrees, in radians. */
const NEARLY_STRAIGHT = Math.PI / 45;

/**
 * Removes creases that are too slight to fold. Runs on a tile's uncropped strands, just before tracing: the
 * optimizer and the pattern editor need the corners that the motif has.
 *
 * Crossings are worked out again, because two strands that met exactly in a removed corner didn't cross
 * before and do now. Returns the same list if there is nothing to remove.
 */
export function mergeNearParallel(strands: readonly Strand[], shape: TileShape): readonly Strand[] {
  const corners = strands.map(({ vertices }) => {
    const slight = slightCorners(vertices);
    const own = vertices.slice(1, -1);
    return slight.length === 0
      ? own
      : own.filter((corner) => !slight.some((other) => samePlace(corner, other)));
  });
  if (corners.every((kept, i) => kept.length + 2 === strands[i]?.vertices.length)) return strands;
  return finishStrands(
    strands.map((strand, i) => ({
      start: pathEnd(strand.start),
      end: pathEnd(strand.end),
      corners: defined(corners[i], 'corners'),
      source: strand.source,
      ...(strand.template === undefined ? {} : { template: strand.template }),
    })),
    shapeEdges(shape),
  );
}

/**
 * Every corner is judged on the original line, so several slight turns in a row all go, whatever they add up
 * to. The headings are subtracted without wrapping around: a slight corner stays if the strand's heading
 * passes from just under 180 degrees to just over -180 there.
 */
function slightCorners(vertices: readonly Point<'tile'>[]): readonly Point<'tile'>[] {
  const headings = vertices.slice(1).map((vertex, i) => {
    const along = subtract(vertex, defined(vertices[i], 'vertex'));
    return Math.atan2(along.y, along.x);
  });
  return vertices
    .slice(1, -1)
    .filter(
      (_, i) =>
        Math.abs(defined(headings[i], 'heading') - defined(headings[i + 1], 'heading')) < NEARLY_STRAIGHT,
    );
}

const pathEnd = ({ edge, proportion, point }: StrandEnd): PathEnd => ({
  line: defined(edge, 'edge: merging comes before cropping'),
  proportion,
  point,
});
