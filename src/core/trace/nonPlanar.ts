import { lieOnEachOther } from '../geometry/segment.ts';
import { type DesignIndex, edgeInGroup } from '../model/designIndex.ts';
import type { StripPoint } from './sections.ts';

/**
 * Tells whether a point of a strip is on an edge that is joined without touching its partner, so that the
 * strip jumps there. Edges that were joined as non-planar but do touch are not a jump.
 */
export function nonPlanarTest(index: DesignIndex): (point: StripPoint) => boolean {
  return (point) => {
    if (point.kind !== 'end' || point.end.edge === null) return false;
    const edge = { tile: point.tile.placed.id, edge: point.end.edge };
    const partner = index.partner(edge);
    return (
      partner !== undefined &&
      !partner.planar &&
      !lieOnEachOther(edgeInGroup(index, edge), edgeInGroup(index, partner.edge))
    );
  };
}
