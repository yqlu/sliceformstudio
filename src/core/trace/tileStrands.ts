import { cropOf, cropStrands } from '../crop/crop.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import type { Surface } from '../model/surface.ts';
import { isDrawn } from '../model/tile.ts';
import { mergeNearParallel } from '../pattern/merge.ts';
import { type EdgeEnd, edgeEnds, type Strand } from '../pattern/strand.ts';
import type { DesignStrands, SharedStrands } from '../pattern/strandsIn.ts';
import { withEveryCrossing } from './everyCrossing.ts';
import { type SurfaceTile, tilesOn } from './surfaceTiles.ts';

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
  all: DesignStrands,
): readonly TileStrands[] {
  const known = new Map<SharedStrands, Pick<TileStrands, 'strands' | 'ends'>>();
  const uncropped = (shared: SharedStrands): Pick<TileStrands, 'strands' | 'ends'> => {
    const before = known.get(shared);
    if (before) return before;
    const { def, strands } = shared;
    // Inferred strands keep even their slightest creases.
    const merged = isDrawn(def) ? mergeNearParallel(strands, def.shape) : strands;
    const result = {
      strands: withEveryCrossing(merged),
      ends: edgeEnds(merged, shapeEdges(def.shape).length),
    };
    known.set(shared, result);
    return result;
  };
  return tilesOn(index, surface).map((placed) => {
    const { strands, ends } = uncropped(all.of(placed.id));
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
