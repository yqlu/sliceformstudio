import {
  err,
  type GroupId,
  groupId,
  ok,
  type Result,
  type TileDefId,
  type TileId,
  tileId,
} from '../brand.ts';
import { lieOnEachOther } from '../geometry/segment.ts';
import { type Affine, apply, compose, type Point, rotation } from '../geometry/space.ts';
import { add, samePlace, scale } from '../geometry/vector.ts';
import type { Design, Group, Join } from '../model/design.ts';
import {
  allTiles,
  type DesignIndex,
  edgeInGroup,
  indexDesign,
  type PlacedTile,
} from '../model/designIndex.ts';
import { changeJoins, changeTiles } from '../model/group.ts';
import type { TileDef } from '../model/tile.ts';
import { uprightTurn } from '../model/upright.ts';
import { APART } from '../tolerances.ts';
import { measuredGroup, replaceGroup, shifted } from './changeGroup.ts';
import type { CommandError } from './command.ts';
import { exactSingle } from './exactGroups.ts';
import { forgetTiles } from './references.ts';

/** See the command placeTile. */
export function singleTile(
  def: TileDef,
  at: Affine<'group', 'canvas'>,
  newId: () => string,
): { readonly tile: TileId; readonly group: Group } {
  const tile = tileId(newId());
  const id = groupId(newId());
  const toGroup = rotation<'tile', 'group'>(uprightTurn(def));
  const measured: Group = {
    kind: 'measured',
    id,
    toCanvas: at,
    tiles: [{ id: tile, def: def.id, toGroup }],
    planarJoins: [],
    nonPlanarJoins: [],
  };
  return { tile, group: exactSingle(def, { group: id, tile }, compose(at, toGroup)) ?? measured };
}

export function placeTile(
  design: Design,
  def: TileDefId,
  at: Affine<'group', 'canvas'>,
  newId: () => string,
): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!index.hasDef(def)) return err({ kind: 'notFound' });
  return ok({ ...design, groups: [...design.groups, singleTile(index.def(def), at, newId).group] });
}

export function transformGroup(
  design: Design,
  id: GroupId,
  toCanvas: Affine<'group', 'canvas'>,
): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!index.hasGroup(id)) return err({ kind: 'notFound' });
  return ok(replaceGroup(design, id, [{ ...index.group(id), toCanvas }]));
}

export function bringToFront(design: Design, id: GroupId): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!index.hasGroup(id)) return err({ kind: 'notFound' });
  if (design.groups.at(-1)?.id === id) return ok(design);
  return ok({ ...design, groups: [...design.groups.filter((group) => group.id !== id), index.group(id)] });
}

/**
 * About half the side of a normal tile, so that every tile of a copy can be told from the one under it. At an
 * odd angle, because tiles repeat in straight lines and a copy should not look like it continues them.
 */
const COPY_STEP: Point<'canvas'> = { x: 10, y: 25 };

/**
 * The copy goes to the end of the list. It lands a step away from the original, or as many steps as it takes
 * until none of its tiles lies exactly on another one. It is painted like the original, and gets no crop points.
 */
export function copyGroup(design: Design, id: GroupId, newId: () => string): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!index.hasGroup(id)) return err({ kind: 'notFound' });
  const ids = new Map(index.tiles(id).map((tile) => [tile.id, tileId(newId())]));
  const renamed = <T extends { readonly id: TileId }>(tile: T): T => ({
    ...tile,
    id: ids.get(tile.id) ?? tile.id,
  });
  const copyJoin = ({ a, b }: Join): Join => ({
    a: { ...a, tile: ids.get(a.tile) ?? a.tile },
    b: { ...b, tile: ids.get(b.tile) ?? b.tile },
  });
  const original = shifted(withTouchingPlanar(index, index.group(id)), freeSpotFor(index, id));
  const copy = changeJoins(
    changeTiles(original, (tiles) => tiles.map(renamed)),
    (joins) => joins.map(copyJoin),
  );
  const colors = design.colors.map((color) => ({
    ...color,
    strips: color.strips.flatMap((strip) => {
      const copied = strip.flatMap((strand) => {
        const tile = ids.get(strand.tile);
        return tile ? [{ ...strand, tile }] : [];
      });
      return copied.length > 0 ? [strip, copied] : [strip];
    }),
  }));
  return ok({ ...design, colors, groups: [...design.groups, { ...copy, id: groupId(newId()) }] });
}

/**
 * Edges that touch can be joined with planar mode off. In a copy such a join counts as planar again. In an exact group
 * only edges in exactly the same place do, so a copy with others gets measured positions.
 */
function withTouchingPlanar(index: DesignIndex, group: Group): Group {
  const touches = ({ a, b }: Join) => lieOnEachOther(edgeInGroup(index, a), edgeInGroup(index, b));
  if (!group.nonPlanarJoins.some(touches)) return group;
  const { planarJoins, nonPlanarJoins, ...measured } = measuredGroup(index, group.id);
  return {
    ...measured,
    planarJoins: [...planarJoins, ...nonPlanarJoins.filter(touches)],
    nonPlanarJoins: nonPlanarJoins.filter((join) => !touches(join)),
  };
}

export function deleteGroup(design: Design, id: GroupId): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!index.hasGroup(id)) return err({ kind: 'notFound' });
  const gone = new Set(index.tiles(id).map((tile) => tile.id));
  return ok(forgetTiles(replaceGroup(design, id, []), gone));
}

/** Keeps the palette, the settings and the crop switch. */
export const clearCanvas = (design: Design): Design => ({
  ...design,
  groups: [],
  crop: { ...design.crop, points: [] },
  colors: [],
});

/** How far to move a copy of a group. */
function freeSpotFor(index: DesignIndex, id: GroupId): Point<'canvas'> {
  const centre = (tile: PlacedTile) => apply(index.toCanvas(tile), { x: 0, y: 0 });
  const copied = index.tiles(id).map(centre);
  const taken = allTiles(index).map(centre);
  for (let steps = 1; ; steps++) {
    const by = scale(COPY_STEP, steps);
    const isFree = copied.every((at) => {
      const moved = add(at, by);
      return !taken.some((other) => samePlace(other, moved, APART));
    });
    if (isFree) return by;
  }
}
