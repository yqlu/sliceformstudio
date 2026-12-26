import { assertNever } from '../brand.ts';
import { shapeEdges } from '../model/shape.ts';
import type { DrawnDef, DrawnMotif, StrandSpec, TileShape } from '../model/tile.ts';
import { customStrands } from './custom.ts';
import { extendedRosetteStrands } from './extendedRosette.ts';
import { hankinStrands } from './hankin.ts';
import { placeStrands } from './place.ts';
import { rosetteStrands } from './rosette.ts';
import { starStrands } from './star.ts';
import type { Strand } from './strand.ts';

const generated = new WeakMap<DrawnDef, readonly Strand[]>();

/**
 * The strands that a definition's motif makes, worked out once per definition. strandsIn has those of placed tiles, also of
 * inferred ones.
 *
 * If a motif makes none, it can't be drawn with its settings, although the sliders allow them. The user has to be
 * told, because the tile stays empty.
 */
export function generateStrands(def: DrawnDef): readonly Strand[] {
  let strands = generated.get(def);
  if (!strands) {
    strands = placeStrands(def.shape, motifStrands(def.shape, def.motif));
    generated.set(def, strands);
  }
  return strands;
}

/**
 * Files name strands by their number. So a motif gives the same strands in the same order in every browser, and for good.
 * - A sine or cosine must never decide how many there are. Where the limit is a whole number, its last bit would decide, and
 *   browsers differ in that. depthLimit.ts is what came of it.
 * - In exact tiles, a strand often leads exactly to where another one starts. It then bends right at the edge, and its end
 *   needs an `angle` of its own, or strips go on in the wrong strand of the next tile. bentAtEdge.test.ts has tilings for that.
 */
function motifStrands(shape: TileShape, motif: DrawnMotif): readonly StrandSpec[] {
  const sides = shapeEdges(shape).length;
  switch (motif.kind) {
    case 'none':
      return [];
    case 'star':
      return starStrands(sides, motif.angle, motif.depth);
    case 'rosette':
      return rosetteStrands(sides, motif.angle, motif.depth);
    case 'extendedRosette':
      return extendedRosetteStrands(sides, motif.angle, motif.depth);
    case 'hankin':
      return hankinStrands(shape, motif.angle, motif.offset);
    case 'custom':
      return customStrands(sides, motif.templates);
    default:
      return assertNever(motif);
  }
}
