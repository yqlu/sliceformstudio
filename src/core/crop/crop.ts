import { overlap } from '../geometry/overlap.ts';
import { type Polygon, polygonEdges } from '../geometry/polygon.ts';
import { type Affine, apply, invert } from '../geometry/space.ts';
import type { Design, Group } from '../model/design.ts';
import type { PlacedTile } from '../model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { edgeEnds, finishStrands, type Strand } from '../pattern/strand.ts';
import { APART } from '../tolerances.ts';
import { cutStrand, isInside } from './cutStrand.ts';

/** The polygon that cuts a group right now. null if there is none or it is turned off. */
export const cropOf = ({ crop }: Pick<Group, 'crop'>): Polygon<'group'> | null =>
  crop?.isOn ? crop.corners : null;

export const isCropped = ({ groups }: Pick<Design, 'groups'>): boolean =>
  groups.some((group) => cropOf(group) !== null);

/** Whether a crop leaves some of a tile. */
export const reaches = (crop: Polygon<'group'>, { def, toGroup }: PlacedTile): boolean =>
  overlap(
    shapeVertices(def.shape).map((vertex) => apply(toGroup, vertex)),
    crop.toReversed(),
    APART,
  );

/**
 * Drops strands outside the crop and cuts those that cross its border. The strands must be uncropped, with nearly parallel
 * segments already merged. Returns the same list if the whole tile is inside.
 */
export function cropStrands(
  strands: readonly Strand[],
  shape: TileShape,
  toGroup: Affine<'tile', 'group'>,
  crop: Polygon<'group'>,
): readonly Strand[] {
  const toTile = invert(toGroup);
  const sides = polygonEdges(crop.map((corner) => apply(toTile, corner)));
  // The side that closes the polygon comes first. That decides which side cuts a strand at one of its corners.
  const lines = [...sides.slice(-1), ...sides.slice(0, -1)];
  if (strands.every(({ vertices }) => vertices.every((vertex) => isInside(lines, vertex)))) return strands;

  const edges = shapeEdges(shape);
  const pieces = strands.flatMap((strand) =>
    cutStrand(strand, { lines, firstLine: edges.length }).map((piece) => ({
      ...piece,
      source: strand.source,
      ...(strand.template === undefined ? {} : { template: strand.template }),
    })),
  );
  const cut = finishStrands(pieces, [...edges, ...lines], edges.length, edgeEnds(strands, edges.length));
  return cut.map((strand, i) => {
    const part = pieces[i]?.part;
    return part ? { ...strand, part } : strand;
  });
}
