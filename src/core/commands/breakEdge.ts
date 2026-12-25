import { edgeIndex, err, type GroupId, groupId, ok, type Result, type TileId } from '../brand.ts';
import { overlap } from '../geometry/overlap.ts';
import { placeLine } from '../geometry/segment.ts';
import { apply, type Point } from '../geometry/space.ts';
import { direction, scale } from '../geometry/vector.ts';
import type { Crop, Design, EdgeRef, Group, Join } from '../model/design.ts';
import { type DesignIndex, edgeOf, indexDesign, type PlacedTile } from '../model/designIndex.ts';
import { changeJoins, changeTiles } from '../model/group.ts';
import { shapeEdges, shapeVertices } from '../model/shape.ts';
import { measuredGroup, replaceGroup, shifted } from './changeGroup.ts';
import type { CommandError } from './command.ts';
import { hasEdge, sameEdge } from './edges.ts';
import { exactIfPossible } from './exactGroups.ts';

/** How far each half moves away from the other, as a part of the edge's length. */
const BREAK_SHIFT = 0.2;

/**
 * Takes a link away, or splits a group in two at a joined edge. In a ring, cutting that one join would not separate
 * anything, so one of its two tiles is cut off from everything it reaches through the other. Links don't hold a group
 * together, and they stay between the parts.
 */
export function breakEdge(design: Design, edge: EdgeRef, newId: () => string): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!hasEdge(index, edge)) return err({ kind: 'notFound' });
  const joined = index.partner(edge);
  if (!joined) return err({ kind: 'notJoined' });
  if (joined.isLink) return ok({ ...design, links: design.links.filter((link) => !isAt(link, edge)) });
  const { edge: partner } = joined;
  const { group } = index.tile(edge.tile);
  // A tile joined to itself can't be split. In an exact group, its two edges would still count as joined.
  if (partner.tile === edge.tile) {
    const alone = changeJoins(measuredGroup(index, group.id), (joins) =>
      joins.filter((join) => !isAt(join, edge)),
    );
    return ok(replaceGroup(design, group.id, [alone]));
  }

  const reached = tilesLeaving(index, edge, partner);
  const away = awayFromPartner(index, edge);
  const clickedStays = !reached.has(edge.tile);
  const part = (includes: (tile: TileId) => boolean, id: GroupId, by: Point<'canvas'>): Group => {
    const tiles = index.tiles(group.id).filter((tile) => includes(tile.id));
    const crop = group.crop && isInside(group.crop, tiles) ? group.crop : null;
    return shifted({ ...partOf(group, includes), id, crop }, by);
  };
  const stays = part((tile) => !reached.has(tile), group.id, clickedStays ? away : scale(away, -1));
  const leaves = part((tile) => reached.has(tile), groupId(newId()), clickedStays ? scale(away, -1) : away);
  const split = replaceGroup(design, group.id, [exactIfPossible(stays, design.palette)]);
  return ok({ ...split, groups: [...split.groups, exactIfPossible(leaves, design.palette)] });
}

/**
 * All joins that breaking an edge takes, which is more than one if the tiles are joined around it too. Of a link, that is
 * only itself. Empty if the edge has no partner.
 */
export function joinsBrokenAt(index: DesignIndex, edge: EdgeRef): readonly Join[] {
  const found = index.partner(edge);
  if (!found) return [];
  if (found.isLink) return index.design.links.filter((link) => isAt(link, edge));
  const { edge: partner } = found;
  const joins = index.joins(index.tile(edge.tile).group.id);
  if (partner.tile === edge.tile) return joins.filter((join) => isAt(join, edge));
  const leaving = tilesLeaving(index, edge, partner);
  return joins.filter(({ a, b }) => leaving.has(a.tile) !== leaving.has(b.tile));
}

/** The part of a group that is split off at an edge between two tiles. */
const tilesLeaving = (index: DesignIndex, edge: EdgeRef, partner: EdgeRef): ReadonlySet<TileId> =>
  chooseCut(cutAt(index, edge.tile, partner.tile), cutAt(index, partner.tile, edge.tile)).reached;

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
  return lines.flatMap((_, i) => {
    const partner = index.partner({ tile, edge: edgeIndex(i, lines.length) });
    return partner && !partner.isLink ? [partner.edge.tile] : [];
  });
};

/** Rather not cut off a tile that is closed in on all sides. Otherwise cut as few joins as possible. */
function chooseCut(atClicked: Cut, atPartner: Cut): Cut {
  if (atClicked.enclosed !== atPartner.enclosed) return atClicked.enclosed ? atPartner : atClicked;
  return atClicked.joins < atPartner.joins ? atClicked : atPartner;
}

/** Otherwise nothing of these tiles would be left, and nobody could see why. */
const isInside = ({ corners }: Crop, tiles: readonly PlacedTile[]): boolean =>
  tiles.some(({ def, toGroup }) =>
    overlap(
      shapeVertices(def.shape).map((vertex) => apply(toGroup, vertex)),
      corners.toReversed(),
    ),
  );

const partOf = (group: Group, includes: (tile: TileId) => boolean): Group =>
  changeJoins(
    changeTiles(group, (tiles) => tiles.filter(({ id }) => includes(id))),
    (joins) => joins.filter(({ a, b }) => includes(a.tile) && includes(b.tile)),
  );

const isAt = ({ a, b }: Join, edge: EdgeRef): boolean => sameEdge(edge, a) || sameEdge(edge, b);

/** Square to the edge, towards the inside of its tile: all tiles list their vertices the same way round. */
function awayFromPartner(index: DesignIndex, edge: EdgeRef): Point<'canvas'> {
  const along = direction(placeLine(index.toCanvas(index.tile(edge.tile)), edgeOf(index, edge)));
  return scale<'canvas'>({ x: -along.y, y: along.x }, BREAK_SHIFT);
}
