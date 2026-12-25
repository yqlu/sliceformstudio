import { defined, type StrandIndex, strandIndex } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { direction, dot, subtract } from '../geometry/vector.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileDef } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import type { StrandEnd } from '../pattern/strand.ts';
import { strandStops } from './trial.ts';

/**
 * Where each strand of a definition is after its motif was varied. null unless they are all still there, each
 * between the same edges and with its corners and crossings in the same order. Segments are counted along that
 * order, so they mean nothing otherwise.
 */
export function followStrands(before: TileDef, after: TileDef): readonly StrandIndex[] | null {
  const [wanted, found] = [identities(before), identities(after)];
  if (wanted.length !== found.length) return null;
  // Hankin motifs join their rays shortest first, so another angle can put the same strands in another order.
  const places = wanted.map((identity, i) =>
    before.motif.kind === 'hankin' ? found.indexOf(identity) : found[i] === identity ? i : -1,
  );
  return places.includes(-1) ? null : places.map(strandIndex);
}

function identities(def: TileDef): readonly string[] {
  const lines = shapeEdges(def.shape);
  const place = ({ edge, point }: StrandEnd, towards: Point<'tile'> | undefined) => {
    if (def.motif.kind !== 'hankin' || edge === null) return edge;
    // Two strands of a Hankin motif leave every edge, often at the same place. They lean to opposite sides.
    const lean = dot(subtract(defined(towards, 'vertex'), point), direction(defined(lines[edge], 'edge')));
    return `${edge}${lean < 0 ? 'l' : 'r'}`;
  };
  return generateStrands(def).map(({ start, end, vertices }, i) => {
    const { stops } = defined(strandStops(def)[i], 'stops');
    const sequence = stops.map((stop) => (stop.crossing ? 'x' : 'o')).join('');
    return `${place(start, vertices[1])} ${place(end, vertices.at(-2))} ${sequence}`;
  });
}
