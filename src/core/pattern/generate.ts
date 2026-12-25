import type { TileDef } from '../model/tile.ts';
import type { Strand } from './strand.ts';

/** The strands that a definition's motif makes. An 'infer' motif makes none until it is run on the canvas. */
export function generateStrands(_def: TileDef): readonly Strand[] {
  throw new Error('Not implemented');
}
