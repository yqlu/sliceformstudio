import { edgeIndex, type TileDefId } from '../brand.ts';
import { near } from '../geometry/numeric.ts';
import { placeLine } from '../geometry/segment.ts';
import type { Line } from '../geometry/vector.ts';
import type { EdgeRef } from '../model/design.ts';
import type { DesignIndex, PlacedTile } from '../model/designIndex.ts';
import { edgeLengthOf, shapeEdges } from '../model/shape.ts';
import { APART } from '../tolerances.ts';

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

export const areEquallyLong = (a: Line<'tile'>, b: Line<'tile'>): boolean =>
  near(edgeLengthOf(a), edgeLengthOf(b), APART);

/** By tile and then by edge, which decides who is joined when several edges are in the same place. */
export const freeEdges = (index: DesignIndex, tiles: readonly PlacedTile[]): readonly PlacedEdge[] =>
  tiles.flatMap((tile) => {
    const lines = shapeEdges(tile.def.shape);
    return lines.flatMap((line, i): readonly PlacedEdge[] => {
      const ref = { tile: tile.id, edge: edgeIndex(i, lines.length) };
      return index.partner(ref) ? [] : [{ ref, line: placeLine(tile.toGroup, line) }];
    });
  });
