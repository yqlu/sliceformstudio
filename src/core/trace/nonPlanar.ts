import { defined, type TileId } from '../brand.ts';
import { lieOnEachOther, placeLine } from '../geometry/segment.ts';
import type { EdgeRef } from '../model/design.ts';
import { type DesignIndex, edgeOf } from '../model/designIndex.ts';
import { type Surface, surfacesOf } from '../model/surface.ts';
import type { StripPoint } from './sections.ts';

/** Whether two linked edges are in the same place on the canvas. */
function touch(index: DesignIndex, one: EdgeRef, other: EdgeRef): boolean {
  const onCanvas = (edge: EdgeRef) => placeLine(index.toCanvas(index.tile(edge.tile)), edgeOf(index, edge));
  return lieOnEachOther(onCanvas(one), onCanvas(other));
}

/** Tells whether a point of a strip is on a linked edge that is somewhere else than its partner, so that the strip jumps there. */
export function nonPlanarTest(index: DesignIndex): (point: StripPoint) => boolean {
  return (point) => {
    if (point.kind !== 'end' || point.end.edge === null) return false;
    const edge = { tile: point.tile.placed.id, edge: point.end.edge };
    const partner = index.partner(edge);
    return partner?.isLink === true && !touch(index, edge, partner.edge);
  };
}

/** Groups that lie flat together, because their links are where they touch. Others can lie anywhere, also on top of each other. */
export type Plane = Surface;

/** Tells which plane of a surface a tile is in. */
export function planesOn(index: DesignIndex, { groups }: Surface): (tile: TileId) => Plane {
  const links = [...new Set(groups.flatMap((group) => index.links(group)))].filter(({ a, b }) =>
    touch(index, a, b),
  );
  const groupOf = (tile: TileId) => index.tile(tile).group.id;
  const planes = surfacesOf(
    groups,
    links.map(({ a, b }) => [groupOf(a.tile), groupOf(b.tile)]),
  );
  const byGroup = new Map(planes.flatMap((plane) => plane.groups.map((group) => [group, plane] as const)));
  return (tile) => defined(byGroup.get(groupOf(tile)), 'plane');
}
