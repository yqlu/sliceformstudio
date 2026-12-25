import { defined, strandIndex } from '../brand.ts';
import { alongEdge } from '../geometry/vector.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { finishStrands, type PathEnd, type Strand, type StrandPath, type StrandSpec } from './strand.ts';

/** Puts specs with absolute corners on the edges of a tile. */
export function placeAbsolute(shape: TileShape, specs: readonly StrandSpec[]): readonly Strand[] {
  const lines = shapeEdges(shape);
  const end = (at: StrandSpec['start']): PathEnd => ({
    line: at.edge,
    proportion: at.proportion,
    point: alongEdge(defined(lines[at.edge], 'edge'), at.proportion),
  });
  const paths = specs.map((spec, i): StrandPath => {
    if (spec.path.kind !== 'absolute') throw new Error('Expected a strand with absolute corners');
    return {
      start: end(spec.start),
      end: end(spec.end),
      corners: spec.path.points,
      source: strandIndex(i),
      ...(spec.template === undefined ? {} : { template: spec.template }),
    };
  });
  return finishStrands(paths, lines);
}
