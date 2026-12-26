import type { GroupId, TileId } from '../../core/brand.ts';
import { apply, type Point } from '../../core/geometry/space.ts';
import type { Line } from '../../core/geometry/vector.ts';
import type { Group, Join } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup, type PlacedTile } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { layersOf } from '../drawing/layers.ts';
import { polygonPath } from '../drawing/paths.ts';

/** What is drawn at once. Only tiles that overlap others are in a layer of their own, in front of those. */
export interface Layer {
  /** From 0 at the back. */
  readonly number: number;
  readonly tiles: readonly PlacedTile[];
  /** Edges that lie on each other, one line for both. */
  readonly joins: readonly Line<'group'>[];
  /** Edges that are glued where they are. Dashes tell that the partner is somewhere else, perhaps in another group. */
  readonly linked: readonly Line<'group'>[];
}

export function groupLayers(index: DesignIndex, group: Group): readonly Layer[] {
  const tiles = index.tiles(group.id);
  const numbers = layerNumbers(index, group);
  const joins = index.joins(group.id).map((join) => ({ ...join, layer: layerOfJoin(index, join) }));
  return Array.from({ length: layerCount(index, group) }, (_, number) => ({
    number,
    tiles: tiles.filter((_, i) => numbers[i] === number),
    joins: joins.flatMap(({ a, layer }) => (layer === number ? [edgeInGroup(index, a)] : [])),
    linked: index
      .links(group.id)
      .flatMap(({ a, b }) => [a, b])
      .filter(({ tile }) => isInLayer(index, tile, group.id, number))
      .map((edge) => edgeInGroup(index, edge)),
  }));
}

/** Shapes never change, so where the tiles of a list are never does either. */
const knownLayers = new WeakMap<Group['tiles'], readonly number[]>();

/** The layer of each tile of a group. */
function layerNumbers(index: DesignIndex, { id, tiles }: Group): readonly number[] {
  const numbers = knownLayers.get(tiles) ?? layersOf(index.tiles(id).map(cornersInGroup));
  knownLayers.set(tiles, numbers);
  return numbers;
}

const layerCount = (index: DesignIndex, group: Group): number =>
  Math.max(0, ...layerNumbers(index, group)) + 1;

/** The paths with the outlines of all its tiles. */
export const outlineIds = (index: DesignIndex, group: Group): readonly string[] =>
  Array.from({ length: layerCount(index, group) }, (_, layer) => layerPathIds(group.id, layer).tiles);

export function layerOfTile(index: DesignIndex, id: TileId): number {
  const { group, position } = index.tile(id);
  return layerNumbers(index, group)[position] ?? 0;
}
export const isInLayer = (index: DesignIndex, tile: TileId, group: GroupId, layer: number): boolean =>
  index.hasTile(tile) && index.tile(tile).group.id === group && layerOfTile(index, tile) === layer;
/** The one line for two edges is drawn with the tile in front. */
export const layerOfJoin = (index: DesignIndex, { a, b }: Join): number =>
  Math.max(layerOfTile(index, a.tile), layerOfTile(index, b.tile));

/** For <use>, in the group's own coordinates. */
export const layerPathIds = (group: GroupId, layer: number) => ({
  tiles: `tiles-${group}-${layer}`,
  freeEdges: `free-edges-${group}-${layer}`,
  handles: `handles-${group}-${layer}`,
});

export const cornersInGroup = ({ def, toGroup }: PlacedTile): readonly Point<'group'>[] =>
  shapeVertices(def.shape).map((corner) => apply(toGroup, corner));
export const outlineInGroup = (tile: PlacedTile): string => polygonPath(cornersInGroup(tile));

/** Each end once. Only these corners have a handle. The others get one under the pointer, to keep the pattern clear. */
export function endsOf(edges: readonly Line<'group'>[]): readonly Point<'group'>[] {
  // Tiles side by side have the same corner, but for rounding.
  const known = new Map(
    edges.flat().map((corner) => [`${corner.x.toFixed(1)} ${corner.y.toFixed(1)}`, corner]),
  );
  return [...known.values()];
}
