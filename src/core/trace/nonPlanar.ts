import { lieOnEachOther, placeLine } from '../geometry/segment.ts';
import { type DesignIndex, edgeOf } from '../model/designIndex.ts';
import type { StripPoint } from './sections.ts';

/** Tells whether a point of a strip is on a linked edge that is somewhere else than its partner, so that the strip jumps there. */
export function nonPlanarTest(index: DesignIndex): (point: StripPoint) => boolean {
  return (point) => {
    if (point.kind !== 'end' || point.end.edge === null) return false;
    const edge = { tile: point.tile.placed.id, edge: point.end.edge };
    const partner = index.partner(edge);
    if (!partner?.isLink) return false;
    const [here, there] = [edge, partner.edge].map((one) =>
      placeLine(index.toCanvas(index.tile(one.tile)), edgeOf(index, one)),
    );
    return here !== undefined && there !== undefined && !lieOnEachOther(here, there);
  };
}
