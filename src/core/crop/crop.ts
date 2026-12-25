import { defined } from '../brand.ts';
import { contains, polygonEdges } from '../geometry/polygon.ts';
import { type Affine, apply, type Point } from '../geometry/space.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { edgeEnds, finishStrands, type Strand, type StrandPath } from '../pattern/strand.ts';
import { cropPointPosition } from './cropPoints.ts';
import { cutStrand } from './cutStrand.ts';
import { convexHull } from './hull.ts';
import { partOf } from './strandPart.ts';
import { canvasToTile } from './toTile.ts';

export { type CropSpot, cropPointPosition, cropSpots } from './cropPoints.ts';

/** Corners of the convex hull, in order. */
export interface CropRegion {
  readonly hull: readonly Point<'canvas'>[];
}

/** null when cropping is off or fewer than 3 points span the hull. */
export function cropRegion(index: DesignIndex): CropRegion | null {
  const { enabled, points } = index.design.crop;
  if (!enabled) return null;
  const hull = convexHull(points.map((point) => cropPointPosition(index, point)));
  return hull.length < 3 ? null : { hull };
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
  const toTile = canvasToTile(toCanvas);
  const hull = region.hull.map((corner) => apply(toTile, corner));
  if (strands.every(({ vertices }) => vertices.every((vertex) => contains(hull, vertex)))) return strands;

  const edges = shapeEdges(shape);
  // The side that closes the hull comes first. The order matters where a strand meets a corner of the hull.
  const sides = polygonEdges(hull);
  const lines = [...sides.slice(-1), ...sides.slice(0, -1)];
  const paths = strands.flatMap((strand) =>
    cutStrand(strand, { hull, lines, firstLine: edges.length }).map(
      (piece): StrandPath => ({
        ...piece,
        source: strand.source,
        ...(strand.template === undefined ? {} : { template: strand.template }),
      }),
    ),
  );
  const cut = finishStrands(paths, [...edges, ...lines], edges.length, edgeEnds(strands, edges.length));
  const wholes = new Map(strands.map(({ source, vertices }) => [source, vertices]));
  return cut.map((strand) => {
    const part = partOf(strand.vertices, defined(wholes.get(strand.source), 'uncropped strand'));
    return part ? { ...strand, part } : strand;
  });
}
