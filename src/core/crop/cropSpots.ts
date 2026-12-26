import type { GroupId } from '../brand.ts';
import { type Polygon, polygonEdges, vertexMean } from '../geometry/polygon.ts';
import { apply, type Point, type Space } from '../geometry/space.ts';
import { distance, midpoint } from '../geometry/vector.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { shapeVertices } from '../model/shape.ts';
import { APART } from '../tolerances.ts';

type SpotKind = 'vertex' | 'edgeMidpoint' | 'center';
interface Spot<S extends Space> {
  readonly kind: SpotKind;
  readonly at: Point<S>;
}

/** The places of a tile that a crop can have its corners at, always in the same order. The tile is given by its vertices. */
export const spotsOfTile = <S extends Space>(vertices: Polygon<S>): readonly Spot<S>[] => [
  ...vertices.map((at) => ({ kind: 'vertex', at }) as const),
  ...polygonEdges(vertices).map((edge) => ({ kind: 'edgeMidpoint', at: midpoint(edge) }) as const),
  { kind: 'center', at: vertexMean(vertices) },
];

/** A place that somebody can pick as a corner of the crop. */
export type CropSpot = Spot<'group'>;

/**
 * The vertices, middles of edges and middles of all tiles of a group. What several tiles have in common is there once. The crop
 * can also have corners where no spot is any more, because it stays when its tiles go.
 */
export function cropSpots(index: DesignIndex, group: GroupId): readonly CropSpot[] {
  const all = index
    .tiles(group)
    .flatMap(({ def, toGroup }) => spotsOfTile(shapeVertices(def.shape).map((at) => apply(toGroup, at))));
  // In this order, an edge that ends in the middle of another one gives its vertex and not the middle.
  const inOrder = (['vertex', 'edgeMidpoint', 'center'] as const).flatMap((kind) =>
    all.filter((spot) => spot.kind === kind),
  );
  return withoutNeighbours(inOrder);
}

/** Without those that are within a pixel of an earlier one. */
function withoutNeighbours<S extends Space>(spots: readonly Spot<S>[]): readonly Spot<S>[] {
  const kept: Spot<S>[] = [];
  const places = new Places<S>();
  for (const spot of spots) {
    if (places.hasNear(spot.at)) continue;
    places.add(spot.at);
    kept.push(spot);
  }
  return kept;
}

/** Finds out quickly whether there is a place within a pixel, by the whole pixel that each of them is in. */
class Places<S extends Space> {
  readonly #byPixel = new Map<string, Point<S>[]>();

  add(at: Point<S>): void {
    const key = `${Math.floor(at.x)},${Math.floor(at.y)}`;
    const others = this.#byPixel.get(key);
    if (others) others.push(at);
    else this.#byPixel.set(key, [at]);
  }
  hasNear(at: Point<S>): boolean {
    const [column, row] = [Math.floor(at.x), Math.floor(at.y)];
    return [-1, 0, 1].some((dx) =>
      [-1, 0, 1].some((dy) =>
        this.#byPixel.get(`${column + dx},${row + dy}`)?.some((other) => distance(other, at) < APART),
      ),
    );
  }
}
