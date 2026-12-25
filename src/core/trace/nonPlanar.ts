import { defined } from '../brand.ts';
import { apply } from '../geometry/space.ts';
import { samePlace } from '../geometry/vector.ts';
import type { EdgeRef } from '../model/design.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import type { StripPoint } from './sections.ts';

/**
 * Tells whether a point of a strip is on an edge that is joined without touching its partner, so that the
 * strip jumps there. Edges that were joined as non-planar but do touch are not a jump.
 */
export function nonPlanarTest(index: DesignIndex): (point: StripPoint) => boolean {
  const ends = ({ tile, edge }: EdgeRef) => {
    const { def, toGroup } = index.tile(tile);
    const [from, to] = defined(shapeEdges(def.shape)[edge], 'edge');
    return { from: apply(toGroup, from), to: apply(toGroup, to) };
  };
  const touch = (a: EdgeRef, b: EdgeRef) => {
    const one = ends(a);
    const other = ends(b);
    return samePlace(one.from, other.to) && samePlace(one.to, other.from);
  };
  return (point) => {
    if (point.kind !== 'end' || point.end.edge === null) return false;
    const edge = { tile: point.tile.placed.id, edge: point.end.edge };
    const partner = index.partner(edge);
    return partner !== undefined && !partner.planar && !touch(edge, partner.edge);
  };
}
