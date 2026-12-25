import type { TileDefId } from '../brand.ts';
import { cropOf, cropStrands } from '../crop/crop.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import type { Surface } from '../model/surface.ts';
import { mergeNearParallel } from '../pattern/merge.ts';
import { placeStrands } from '../pattern/place.ts';
import { type EdgeEnd, edgeEnds, type Strand } from '../pattern/strand.ts';
import { withEveryCrossing } from './everyCrossing.ts';
import { type SurfaceTile, tilesOn } from './surfaceTiles.ts';

/** Uncropped strands of each definition. The app passes generated ones, tests pass the ones a file stored. */
export type StrandTable = ReadonlyMap<TileDefId, readonly Strand[]>;

/** For each edge of a tile, the strand ends on it. */
export type EndsByEdge = readonly (readonly EdgeEnd[])[];

/** A placed tile with the strands that strips are traced through. */
export interface TileStrands {
  readonly placed: SurfaceTile;
  readonly strands: readonly Strand[];
  readonly ends: EndsByEdge;
  /** The strands that end on an edge are matched as they were before cropping. */
  readonly endsBeforeCropping: EndsByEdge;
}

/**
 * The strands of every tile on a surface, after merging nearly parallel segments and cropping, and with all of their
 * crossings.
 */
export function strandsToTrace(
  index: DesignIndex,
  surface: Surface,
  table: StrandTable,
): readonly TileStrands[] {
  const shared = new Map<TileDefId, Pick<TileStrands, 'strands' | 'ends'>>();
  const uncropped = ({ id, def }: SurfaceTile): Pick<TileStrands, 'strands' | 'ends'> => {
    const { tile } = index.tile(id);
    const known = tile.ownStrands ? undefined : shared.get(def.id);
    if (known) return known;
    const strands = tile.ownStrands ? placeStrands(def.shape, tile.ownStrands) : (table.get(def.id) ?? []);
    // Inferred strands keep even their slightest creases.
    const merged = def.motif.kind === 'infer' ? strands : mergeNearParallel(strands, def.shape);
    const result = {
      strands: withEveryCrossing(merged),
      ends: edgeEnds(merged, shapeEdges(def.shape).length),
    };
    if (!tile.ownStrands) shared.set(def.id, result);
    return result;
  };
  return tilesOn(index, surface).map((placed) => {
    const { strands, ends } = uncropped(placed);
    const { group, toGroup } = index.tile(placed.id);
    const crop = cropOf(group);
    if (!crop) return { placed, strands, ends, endsBeforeCropping: ends };
    const { shape } = placed.def;
    const cut = cropStrands(strands, shape, toGroup, crop);
    return {
      placed,
      strands: cut === strands ? strands : withEveryCrossing(cut),
      ends: edgeEnds(cut, shapeEdges(shape).length),
      endsBeforeCropping: ends,
    };
  });
}
