import { defined, type StrandIndex, strandIndex } from '../brand.ts';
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
  // Two strands of a Hankin motif leave every edge, often at the same place. They lean to opposite sides.
  const side = ({ angle }: StrandEnd) => (def.motif.kind !== 'hankin' ? '' : angle < Math.PI / 2 ? 'l' : 'r');
  return generateStrands(def).map(({ start, end }, i) => {
    const { stops } = defined(strandStops(def)[i], 'stops');
    const sequence = stops.map((stop) => (stop.crossing ? 'x' : 'o')).join('');
    return `${start.edge}${side(start)} ${end.edge}${side(end)} ${sequence}`;
  });
}
