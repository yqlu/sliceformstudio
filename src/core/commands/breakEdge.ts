import { edgeIndex, err, groupId, ok, type Result, type TileId } from '../brand.ts';
import { apply, type Point } from '../geometry/space.ts';
import { direction, scale } from '../geometry/vector.ts';
import type { Design, EdgeRef, Join, MeasuredGroup } from '../model/design.ts';
import { type DesignIndex, indexDesign } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import type { CommandError } from './command.ts';
import { edgeOf, hasEdge, withoutJoinsOf } from './edges.ts';
import { measuredGroup, replaceGroup, shifted } from './groups.ts';

/** How far each half moves away from the other, as a part of the edge's length. */
const BREAK_SHIFT = 0.2;

/**
 * Splits a group in two at a joined edge. In a ring, cutting that one join would not separate anything, so
 * one of its two tiles is cut off from everything it reaches through the other.
 */
export function breakEdge(design: Design, edge: EdgeRef, newId: () => string): Result<Design, CommandError> {
  const index = indexDesign(design);
  const partner = hasEdge(index, edge) ? index.partner(edge)?.edge : undefined;
  if (!partner) return err({ kind: 'notFound' });
  const group = measuredGroup(index, index.tile(edge.tile).group.id);
  if (partner.tile === edge.tile) {
    // A tile joined to itself can't be split. The legacy app fails halfway here.
    return ok(replaceGroup(design, group.id, [withoutJoinsOf(group, [edge])]));
  }

  const { reached } = chooseCut(cutAt(index, edge.tile, partner.tile), cutAt(index, partner.tile, edge.tile));
  const away = awayFromPartner(index, edge);
  const clickedStays = !reached.has(edge.tile);
  const stays = shifted(
    part(group, (tile) => !reached.has(tile)),
    clickedStays ? away : scale(away, -1),
  );
  const leaves = shifted(
    { ...part(group, (tile) => reached.has(tile)), id: groupId(newId()) },
    clickedStays ? scale(away, -1) : away,
  );
  const split = replaceGroup(design, group.id, [stays]);
  return ok({ ...split, groups: [...split.groups, leaves] });
}

interface Cut {
  /** The tiles that would leave: all that one tile reaches through the other one. */
  readonly reached: ReadonlySet<TileId>;
  /** How many joins that takes. */
  readonly joins: number;
  /** Whether those are all edges of the tile. */
  readonly enclosed: boolean;
}

function cutAt(index: DesignIndex, tile: TileId, through: TileId): Cut {
  const reached = new Set([through]);
  // A Set can grow while it is being walked, and new members are visited too.
  for (const next of reached) {
    for (const neighbour of neighbours(index, next)) if (neighbour !== tile) reached.add(neighbour);
  }
  const joins = neighbours(index, tile).filter((neighbour) => reached.has(neighbour)).length;
  return { reached, joins, enclosed: joins === shapeEdges(index.tile(tile).def.shape).length };
}

/** Lists a tile once for every edge it shares. */
const neighbours = (index: DesignIndex, tile: TileId): readonly TileId[] => {
  const lines = shapeEdges(index.tile(tile).def.shape);
  return lines.flatMap((_, i) => index.partner({ tile, edge: edgeIndex(i, lines.length) })?.edge.tile ?? []);
};

/** Rather not cut off a tile that is closed in on all sides. Otherwise cut as few joins as possible. */
function chooseCut(atClicked: Cut, atPartner: Cut): Cut {
  if (atClicked.enclosed !== atPartner.enclosed) return atClicked.enclosed ? atPartner : atClicked;
  return atClicked.joins < atPartner.joins ? atClicked : atPartner;
}

function part(group: MeasuredGroup, includes: (tile: TileId) => boolean): MeasuredGroup {
  const inside = ({ a, b }: Join) => includes(a.tile) && includes(b.tile);
  return {
    ...group,
    tiles: group.tiles.filter((tile) => includes(tile.id)),
    planarJoins: group.planarJoins.filter(inside),
    nonPlanarJoins: group.nonPlanarJoins.filter(inside),
  };
}

/** Square to the edge, towards the inside of its tile: all tiles list their vertices the same way round. */
function awayFromPartner(index: DesignIndex, edge: EdgeRef): Point<'canvas'> {
  const place = index.toCanvas(index.tile(edge.tile));
  const [from, to] = edgeOf(index, edge);
  const along = direction<'canvas'>([apply(place, from), apply(place, to)]);
  return scale<'canvas'>({ x: -along.y, y: along.x }, BREAK_SHIFT);
}
