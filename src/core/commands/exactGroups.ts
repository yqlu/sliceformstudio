import { defined, type GroupId, type TileId } from '../brand.ts';
import { liftRotation, liftVector, ringOf } from '../exact/cyclotomicRing.ts';
import { commonSize, type RingSize, rotationStep, sameSize } from '../exact/ring.ts';
import { type Affine, compose, invert } from '../geometry/space.ts';
import type { EdgeRef, ExactGroup, ExactTile, Group, Join, MeasuredGroup } from '../model/design.ts';
import { type DesignIndex, edgeKey } from '../model/designIndex.ts';
import { exactEdges, matchGroup, placeAgainst, toGroupOf } from '../model/exactGroup.ts';
import { isKnown, knownShapeOf, sizeOfShape } from '../model/exactShape.ts';
import type { TileDef } from '../model/tile.ts';
import { putTogether, rebuildGroup } from '../recognize/group.ts';
import { readingOfExact, readTiles } from '../recognize/tile.ts';

/**
 * A new group with one tile. null if the shape is measured or too complicated, or if it touches itself: two of its own
 * edges would count as joined then.
 */
export function exactSingle(
  def: TileDef,
  ids: { readonly group: GroupId; readonly tile: TileId },
  toCanvas: Affine<'tile', 'canvas'>,
): ExactGroup | null {
  const { shape } = def;
  if (!isKnown(shape)) return null;
  const ring = sizeOfShape(shape);
  if (!ring) return null;
  const place = { rotation: rotationStep(0, ring.order), vertex0: ringOf(ring.order).zero };
  const group: ExactGroup = {
    kind: 'exact',
    id: ids.group,
    ring,
    // The origin of the group is a corner of the tile and not its middle.
    toCanvas: compose(toCanvas, invert(toGroupOf(place, shape, ring))),
    tiles: [{ id: ids.tile, def: def.id, ...place }],
    nonPlanarJoins: [],
  };
  return matchGroup(group, () => def).joins.length > 0 ? null : group;
}

/**
 * Moves the group of the edge `b` until this edge lies on the edge `a`, and merges the two groups. `others` lists all
 * other edges that lie on each other then, within a pixel. null if the positions can't be exact with these joins.
 */
export function mergeExactly(index: DesignIndex, { a, b }: Join, others: readonly Join[]): ExactGroup | null {
  const [stays, comes] = [index.tile(a.tile).group, index.tile(b.tile).group];
  if (stays.kind !== 'exact' || comes.kind !== 'exact') return null;
  const ring = commonSize([stays.ring, comes.ring]);
  if (!ring) return null;
  const fixed = { tiles: lifted(stays, ring), edge: a };
  const moving = { tiles: lifted(comes, ring), edge: b };
  const merged: ExactGroup = {
    ...stays,
    ring,
    tiles: [...fixed.tiles, ...movedAgainst(index, fixed, moving, ring)],
    nonPlanarJoins: [...stays.nonPlanarJoins, ...comes.nonPlanarJoins],
  };
  // Numbers can get too large to be exact, and then a file can't have them either.
  if (!merged.tiles.every(({ vertex0 }) => ringOf(ring.order).isVector(vertex0))) return null;
  // Turned and moved together, the tiles of each group are joined to each other as before.
  const before = [stays, comes].flatMap(({ id }) => index.joins(id).filter(({ planar }) => planar)).length;
  const { joins, stacked } = matchGroup(merged, (id) => index.def(id));
  const wanted = new Map([{ a, b }, ...others].map((join) => [edgeKey(join.a), edgeKey(join.b)]));
  const found = joins.filter((join) => wanted.get(edgeKey(join.a)) === edgeKey(join.b)).length;
  const areTheSame = found === wanted.size && joins.length === before + found && stacked.length === 0;
  return areTheSame ? merged : null;
}

/**
 * Gives a measured group exact positions if all of its tiles have exact shapes and still fit together. What was in the way
 * may be gone after a break: a tile that nearly fitted, or two groups linked where they were.
 */
export function exactIfPossible(group: Group, palette: readonly TileDef[]): Group {
  if (group.kind === 'exact') return group;
  const defs = exactTilesOf(group, palette);
  if (!defs) return group;
  // Tiles with exact shapes hardly move, and nothing here checks whether a crop would still cut off the same.
  const mayStretch = false;
  const { result } = rebuildGroup(group, readTiles(defs), new Map(), mayStretch);
  return result.ok ? result.value : group;
}

export interface CompletedGroup {
  readonly group: Group;
  /** Those that were missing. */
  readonly joins: readonly Join[];
}

/**
 * Finds the joins that are missing only because sizes were typed with a few decimals: with exact sizes, the edges lie on
 * each other. null if there are none, if the tiles don't fit together or if one of those edges has another partner.
 *
 * The rounding errors of tiles that were joined one by one add up, so tiles may move by several px. This is only for
 * someone who asked for it.
 */
export function completeExactly(group: MeasuredGroup, palette: readonly TileDef[]): CompletedGroup | null {
  const defs = exactTilesOf(group, palette);
  if (!defs) return null;
  const readings = new Map(defs.map((def) => [def.id, readingOfExact(def, knownShapeOf(def))]));
  const joinedBy = (planarJoins: readonly Join[]) =>
    putTogether({ ...group, planarJoins }, readings, Number.POSITIVE_INFINITY);
  const before = joinedBy(group.planarJoins);
  if (before.ok || before.error.kind !== 'notJoined') return null;
  const { joins } = before.error;
  const taken = new Set(group.nonPlanarJoins.flatMap(({ a, b }) => [edgeKey(a), edgeKey(b)]));
  if (joins.some(({ a, b }) => taken.has(edgeKey(a)) || taken.has(edgeKey(b)))) return null;
  const after = joinedBy([...group.planarJoins, ...joins]);
  return after.ok ? { group: after.value.group, joins } : null;
}

/** The definitions of its tiles. null if one of them has no exact shape. */
function exactTilesOf(group: Group, palette: readonly TileDef[]): readonly TileDef[] | null {
  const used = new Set(group.tiles.map(({ def }) => def));
  const defs = palette.filter(({ id }) => used.has(id));
  return defs.every(({ shape }) => isKnown(shape)) ? defs : null;
}

/** The tiles of a group, with places in a larger ring. */
function lifted({ ring, tiles }: ExactGroup, to: RingSize): readonly ExactTile[] {
  if (sameSize(ring, to)) return tiles;
  return tiles.map((tile) => ({
    ...tile,
    rotation: liftRotation(tile.rotation, ring, to),
    vertex0: liftVector(tile.vertex0, ring, to),
  }));
}

/** One of two edges to put against each other, and the tiles that go with it. */
interface Side {
  readonly tiles: readonly ExactTile[];
  readonly edge: EdgeRef;
}

function movedAgainst(index: DesignIndex, fixed: Side, moving: Side, size: RingSize): readonly ExactTile[] {
  const ring = ringOf(size.order);
  const tileOf = ({ tiles, edge }: Side) => {
    const { position, def } = index.tile(edge.tile);
    return { place: defined(tiles[position], 'tile'), shape: knownShapeOf(def) };
  };
  const [onto, tile] = [tileOf(fixed), tileOf(moving)];
  const edge = defined(exactEdges(onto.place, onto.shape, size)[fixed.edge.edge], 'edge');
  const place = placeAgainst(edge, tile.shape, moving.edge.edge, size);
  const turn = place.rotation - tile.place.rotation;
  const shift = ring.subtract(place.vertex0, ring.rotate(tile.place.vertex0, turn));
  return moving.tiles.map((other) => ({
    ...other,
    rotation: rotationStep(other.rotation + turn, size.order),
    vertex0: ring.add(ring.rotate(other.vertex0, turn), shift),
  }));
}
