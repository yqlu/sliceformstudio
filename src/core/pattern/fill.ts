import { cross, direction, dot, type Line, norm, scale, subtract } from '../geometry/vector.ts';
import type { TileShape } from '../model/tile.ts';
import { ON_EACH_OTHER } from '../tolerances.ts';
import { inferStrands } from './infer.ts';
import { strandsInside } from './inside.ts';
import { placeStrands } from './place.ts';
import { type EdgeEnd, type Strand, segmentsOf } from './strand.ts';

/** Why an inferred tile has no strands. */
export type WhyEmpty =
  /** None end at it. */
  | 'noStrands'
  /** Those that do can't go on in pairs. */
  | 'noPairs'
  /** They can, but not within the tile, so strips would lie on other tiles. */
  | 'leavesTile'
  /** Two of them would run in the same place, and then no strip can go over or under the other. */
  | 'onEachOther';

export interface Filled {
  readonly strands: readonly Strand[];
  /** null if it has strands. */
  readonly whyEmpty: WhyEmpty | null;
}

/**
 * The strands of an inferred tile, which continue those of its neighbors. It is either complete or empty. `across` has the
 * strand ends on the edge that each of its edges is joined to, as in inferStrands.
 */
export function fillTile(
  shape: TileShape,
  across: readonly (readonly Pick<EdgeEnd, 'proportion' | 'angle'>[])[],
): Filled {
  const empty = (whyEmpty: WhyEmpty): Filled => ({ strands: [], whyEmpty });
  if (across.every((ends) => ends.length === 0)) return empty('noStrands');
  const specs = inferStrands(shape, across);
  if (!specs) return empty('noPairs');
  const strands = placeStrands(shape, specs);
  if (!strandsInside(shape, strands)) return empty('leavesTile');
  return someOnEachOther(strands) ? empty('onEachOther') : { strands, whyEmpty: null };
}

function someOnEachOther(strands: readonly Strand[]): boolean {
  const pieces = strands.flatMap(({ vertices }) => segmentsOf(vertices));
  return pieces.some((piece, i) => pieces.slice(i + 1).some((other) => lieOnEachOther(piece, other)));
}

function lieOnEachOther(piece: Line<'tile'>, other: Line<'tile'>): boolean {
  const { apart, along } = ON_EACH_OTHER;
  const length = norm(direction(piece));
  if (length < along) return false;
  const heading = scale(direction(piece), 1 / length);
  const ends = other.map((end) => subtract(end, piece[0]));
  if (ends.some((end) => Math.abs(cross(heading, end)) > apart)) return false;
  const [from = 0, to = 0] = ends.map((end) => dot(end, heading)).sort((a, b) => a - b);
  return Math.min(to, length) - Math.max(from, 0) > along;
}
