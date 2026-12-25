import { defined, type StrandIndex, strandIndex } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { direction, dot, subtract } from '../geometry/vector.ts';
import { shapeEdges } from '../model/shape.ts';
import type { DrawnDef } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import type { Strand, StrandEnd } from '../pattern/strand.ts';
import { strandStops } from './trial.ts';

/**
 * Where each strand of a definition is after its motif was varied. null unless they are all still there, each
 * between the same edges and with its corners and its crossings with the others in the same order. Segments are
 * counted along that order, so they mean nothing otherwise.
 */
export function followStrands(before: DrawnDef, after: DrawnDef): readonly StrandIndex[] | null {
  const [wanted, found] = [identities(before), identities(after)];
  if (wanted.length !== found.length) return null;
  const places = wanted.map((identity) => found.indexOf(identity));
  return places.includes(-1) ? null : places.map(strandIndex);
}

/** Different for every strand of a definition. */
function identities(def: DrawnDef): readonly string[] {
  const names = generateStrands(def).map((strand, i) => nameOf(def, strand, i));
  return strandStops(def).map(({ stops }, i) => {
    const sequence = stops.map(({ crossing, others }) =>
      // Strands that cross within a pixel are listed in any order.
      crossing ? `x[${others.map((other) => names[other]).sort()}]` : 'o',
    );
    return `${names[i]}: ${sequence.join('')}`;
  });
}

/** Names a strand by the edges it connects and by what else tells it from the others with the same edges. */
function nameOf({ shape, motif }: DrawnDef, { start, end, vertices }: Strand, index: number): string {
  // Other motifs list the same strands in the same order at any angle.
  if (motif.kind !== 'hankin') return `${index} ${start.edge}-${end.edge}`;
  // Hankin motifs join their rays shortest first, so another angle can put the same strands in another order.
  // Two strands leave every edge, often at the same place. They lean to opposite sides.
  const lines = shapeEdges(shape);
  const place = ({ edge, point }: StrandEnd, towards: Point<'tile'> | undefined) => {
    const line = defined(lines[defined(edge, 'edge of an uncropped strand')], 'edge');
    const lean = dot(subtract(defined(towards, 'vertex'), point), direction(line));
    return `${edge}${lean < 0 ? 'l' : 'r'}`;
  };
  return `${place(start, vertices[1])}-${place(end, vertices.at(-2))}`;
}
