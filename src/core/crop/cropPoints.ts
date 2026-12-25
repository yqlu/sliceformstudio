import { assertNever, defined, edgeIndex } from '../brand.ts';
import { apply, type Point } from '../geometry/space.ts';
import { midpoint, samePlace } from '../geometry/vector.ts';
import type { CropPoint } from '../model/design.ts';
import { allTiles, type DesignIndex, type PlacedTile } from '../model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../model/shape.ts';
import { APART } from '../tolerances.ts';

export function cropPointPosition(index: DesignIndex, point: CropPoint): Point<'canvas'> {
  const tile = index.tile(point.kind === 'edgeMidpoint' ? point.edge.tile : point.tile);
  return apply(index.toCanvas(tile), positionInTile(tile, point));
}

function positionInTile({ def: { shape } }: PlacedTile, point: CropPoint): Point<'tile'> {
  switch (point.kind) {
    case 'vertex':
      return defined(shapeVertices(shape)[point.vertex], 'vertex');
    case 'edgeMidpoint':
      return midpoint(defined(shapeEdges(shape)[point.edge.edge], 'edge'));
    case 'center':
      return { x: 0, y: 0 };
    default:
      return assertNever(point);
  }
}

/** A place on the canvas that can be picked as a corner of the crop region. */
export interface CropSpot {
  readonly at: Point<'canvas'>;
  /**
   * All the crop points here, at least one. Joined tiles have their own point for a corner or midpoint they
   * share. Pick the first of them, but check for all of them, because an opened file can use any.
   */
  readonly points: readonly [CropPoint, ...CropPoint[]];
}

/** Every vertex, edge midpoint and tile centre: first the vertices of all tiles, then the midpoints, then the centres. */
export function allCropPoints(index: DesignIndex): readonly CropPoint[] {
  const tiles = allTiles(index);
  return [
    ...tiles.flatMap(({ id: tile, def }) =>
      shapeVertices(def.shape).map((_, vertex): CropPoint => ({ kind: 'vertex', tile, vertex })),
    ),
    ...tiles.flatMap(({ id: tile, def }) =>
      shapeEdges(def.shape).map(
        (_, edge, { length }): CropPoint => ({
          kind: 'edgeMidpoint',
          edge: { tile, edge: edgeIndex(edge, length) },
        }),
      ),
    ),
    ...tiles.map(({ id: tile }): CropPoint => ({ kind: 'center', tile })),
  ];
}

/** The places of all crop points, in the same order. */
export function cropSpots(index: DesignIndex): readonly CropSpot[] {
  const spots: { readonly at: Point<'canvas'>; readonly points: [CropPoint, ...CropPoint[]] }[] = [];
  // Spots by the whole pixel they are in. Points in the same place are at most one pixel further on.
  const byPixel = new Map<string, typeof spots>();
  for (const point of allCropPoints(index)) {
    const at = cropPointPosition(index, point);
    const [column, row] = [Math.floor(at.x), Math.floor(at.y)];
    const known = [-1, 0, 1]
      .flatMap((dx) => [-1, 0, 1].flatMap((dy) => byPixel.get(`${column + dx},${row + dy}`) ?? []))
      .find((spot) => samePlace(spot.at, at, APART));
    if (known) {
      known.points.push(point);
      continue;
    }
    const spot: (typeof spots)[number] = { at, points: [point] };
    spots.push(spot);
    const key = `${column},${row}`;
    byPixel.set(key, [...(byPixel.get(key) ?? []), spot]);
  }
  return spots;
}
