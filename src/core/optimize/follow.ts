import { defined, type StrandIndex, strandIndex } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { direction, dot, subtract } from '../geometry/vector.ts';
import { shapeEdges } from '../model/shape.ts';
import type { DrawnDef } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import type { Strand, StrandEnd } from '../pattern/strand.ts';
import type { StrandPart } from './lines.ts';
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

/**
 * Where a part of a strand is after somebody gave the tile another motif. Unlike for the optimizer, other strands may have
 * come or gone. null if the strand has none or not as many corners any more, or if the line ended at a crossing that is gone.
 */
export function followPart(before: DrawnDef, after: DrawnDef, part: StrandPart): StrandPart | null {
  if (before.motif === after.motif) return part;
  const places = followStrands(before, after);
  if (places) return { ...part, strand: defined(places[part.strand], 'strand') };
  const [names, others] = [strandNames(before), strandNames(after)];
  const strand = others.indexOf(defined(names[part.strand], 'strand'));
  if (strand < 0) return null;
  const [was, is] = [stopsIn(before, names, part.strand), stopsIn(after, others, strand)];
  if (cornersIn(was) !== cornersIn(is)) return null;
  const [from, to] = [sameStop(was, is, part.from), sameStop(was, is, part.to)];
  return from === null || to === null || from >= to ? null : { strand: strandIndex(strand), from, to };
}

interface NamedStop {
  /** How many corners come before it. */
  readonly corner: number;
  /** The strands that cross there. null for a corner. */
  readonly crossed: string | null;
}

function stopsIn(def: DrawnDef, names: readonly string[], strand: number): readonly NamedStop[] {
  const stops = strandStops(def)[strand]?.stops ?? [];
  let corner = 0;
  return stops.map(({ crossing, others }, i) => {
    const isEnd = i === 0 || i === stops.length - 1;
    if (isEnd || !crossing) return { corner: corner++, crossed: null };
    return { corner, crossed: crossedBy(others, names) };
  });
}

const cornersIn = (stops: readonly NamedStop[]): number =>
  stops.filter(({ crossed }) => crossed === null).length;

/** The same corner, or the same crossing between the same corners. A strand can cross another one twice there. */
function sameStop(was: readonly NamedStop[], is: readonly NamedStop[], place: number): number | null {
  const same = (stop: NamedStop) =>
    stop.corner === was[place]?.corner && stop.crossed === was[place]?.crossed;
  const count = was.slice(0, place).filter(same).length;
  return [...is.keys()].filter((i) => same(defined(is[i], 'stop')))[count] ?? null;
}

const crossedBy = (others: readonly number[], names: readonly string[]): string =>
  // Strands that cross within a pixel are listed in any order.
  others
    .map((other) => names[other])
    .sort()
    .join();

const strandNames = (def: DrawnDef): readonly string[] =>
  generateStrands(def).map((strand, i) => nameOf(def, strand, i));

/** Different for every strand of a definition. */
function identities(def: DrawnDef): readonly string[] {
  const names = strandNames(def);
  return strandStops(def).map(({ stops }, i) => {
    const sequence = stops.map(({ crossing, others }) => (crossing ? `x[${crossedBy(others, names)}]` : 'o'));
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
