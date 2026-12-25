import { polygonArea, polygonEdges } from '../geometry/polygon.ts';
import { type Affine, apply, invert, type Point } from '../geometry/space.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { edgeEnds, finishStrands, type Strand } from '../pattern/strand.ts';
import { cropPointPosition } from './cropPoints.ts';
import { cutStrand, isInside } from './cutStrand.ts';
import { convexHull } from './hull.ts';

export { allCropPoints, type CropSpot, cropPointPosition, cropSpots } from './cropPoints.ts';

/** Corners of the convex hull, in order. */
export interface CropRegion {
  readonly hull: readonly Point<'canvas'>[];
}

/** px². Points on one line can span a sliver, because positions in a file are up to 0.0002 px off. */
const SMALLEST_AREA = 1;

/** null when cropping is off or the points don't span an area. */
export function cropRegion(index: DesignIndex): CropRegion | null {
  const { enabled, points } = index.design.crop;
  if (!enabled) return null;
  const hull = convexHull(points.map((point) => cropPointPosition(index, point)));
  return polygonArea(hull) < SMALLEST_AREA ? null : { hull };
}

/**
 * Drops strands outside the region and cuts those that cross its border. The strands must be uncropped, with
 * nearly parallel segments already merged. Returns the same list if the whole tile is inside.
 */
export function cropStrands(
  strands: readonly Strand[],
  shape: TileShape,
  toCanvas: Affine<'tile', 'canvas'>,
  region: CropRegion,
): readonly Strand[] {
  const toTile = invert(toCanvas);
  const sides = polygonEdges(region.hull.map((corner) => apply(toTile, corner)));
  // The side that closes the hull comes first. That decides which side cuts a strand at a corner of the hull.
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
