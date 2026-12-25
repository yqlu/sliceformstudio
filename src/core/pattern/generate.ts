import { assertNever } from '../brand.ts';
import { shapeEdges } from '../model/shape.ts';
import type { Motif, StrandSpec, TileDef, TileShape } from '../model/tile.ts';
import { customStrands } from './custom.ts';
import { extendedRosetteStrands } from './extendedRosette.ts';
import { hankinStrands } from './hankin.ts';
import { placeStrands } from './place.ts';
import { rosetteStrands } from './rosette.ts';
import { starStrands } from './star.ts';
import type { Strand } from './strand.ts';

const generated = new WeakMap<TileDef, readonly Strand[]>();

/**
 * The strands that a definition's motif makes, worked out once per definition. An 'infer' motif makes none
 * until it is run on the canvas.
 *
 * If any other motif makes none, it can't be drawn with its settings, although the sliders allow them. The
 * user has to be told, because the tile stays empty.
 */
export function generateStrands(def: TileDef): readonly Strand[] {
  let strands = generated.get(def);
  if (!strands) {
    strands = placeStrands(def.shape, motifStrands(def.shape, def.motif));
    generated.set(def, strands);
  }
  return strands;
}

function motifStrands(shape: TileShape, motif: Motif): readonly StrandSpec[] {
  const sides = shapeEdges(shape).length;
  switch (motif.kind) {
    case 'none':
    case 'infer':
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
