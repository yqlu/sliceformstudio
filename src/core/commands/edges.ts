import type { TileDefId } from '../brand.ts';
import { defined, edgeIndex } from '../brand.ts';
import { type Affine, apply } from '../geometry/space.ts';
import { type Line, samePlace } from '../geometry/vector.ts';
import type { EdgeRef, Join, MeasuredGroup } from '../model/design.ts';
import type { DesignIndex, PlacedTile } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';

/** An edge and where it is in its group, or in another group that it is about to join. */
export interface PlacedEdge {
  readonly ref: EdgeRef;
  readonly line: Line<'group'>;
}

export const sameEdge = (a: EdgeRef, b: EdgeRef): boolean => a.tile === b.tile && a.edge === b.edge;

/** False for ids and numbers that don't exist, which DesignIndex would throw on. */
export const hasEdge = (index: DesignIndex, { tile, edge }: EdgeRef): boolean =>
  index.hasTile(tile) && shapeEdges(index.tile(tile).def.shape)[edge] !== undefined;

export const defHasEdge = (index: DesignIndex, def: TileDefId, edge: number): boolean =>
  index.hasDef(def) && shapeEdges(index.def(def).shape)[edge] !== undefined;

export const edgeOf = (index: DesignIndex, { tile, edge }: EdgeRef): Line<'tile'> =>
  defined(shapeEdges(index.tile(tile).def.shape)[edge], 'edge');

export const edgeInGroup = (index: DesignIndex, edge: EdgeRef): Line<'group'> =>
  placeLine(index.tile(edge.tile).toGroup, edgeOf(index, edge));

export const placeLine = <A extends 'tile' | 'group', B extends 'group' | 'canvas'>(
  place: Affine<A, B>,
  [from, to]: Line<A>,
): Line<B> => [apply(place, from), apply(place, to)];

/** By tile and then by edge, which decides who is joined when several edges are in the same place. */
export const freeEdges = (index: DesignIndex, tiles: readonly PlacedTile[]): readonly PlacedEdge[] =>
  tiles.flatMap((tile) => {
    const lines = shapeEdges(tile.def.shape);
    return lines.flatMap((line, i): readonly PlacedEdge[] => {
      const ref = { tile: tile.id, edge: edgeIndex(i, lines.length) };
      return index.partner(ref) ? [] : [{ ref, line: placeLine(tile.toGroup, line) }];
    });
  });

/**
 * Whether two edges are in the same place, within a pixel, with their tiles on opposite sides. The legacy app
 * compares x and y on the canvas, so that turning a group could change the answer. Comparing in the group's
 * own frame gives the same answer wherever the group sits.
 */
export const lieOnEachOther = (a: Line<'group'>, b: Line<'group'>): boolean =>
  samePlace(a[0], b[1]) && samePlace(a[1], b[0]);

/** The group without the joins of these edges. */
export function withoutJoinsOf(group: MeasuredGroup, edges: readonly EdgeRef[]): MeasuredGroup {
  const stays = ({ a, b }: Join) => !edges.some((edge) => sameEdge(edge, a) || sameEdge(edge, b));
  return {
    ...group,
    planarJoins: group.planarJoins.filter(stays),
    nonPlanarJoins: group.nonPlanarJoins.filter(stays),
  };
}
