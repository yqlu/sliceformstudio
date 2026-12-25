import {
  err,
  type GroupId,
  groupId,
  ok,
  type Result,
  radians,
  type TileDefId,
  type TileId,
  tileId,
} from '../brand.ts';
import { type Affine, apply, compose, type Point, rotation } from '../geometry/space.ts';
import { add, samePlace, scale } from '../geometry/vector.ts';
import type { Design, Group, Join } from '../model/design.ts';
import { allTiles, type DesignIndex, indexDesign, type PlacedTile } from '../model/designIndex.ts';
import { changeJoins, changeTiles } from '../model/group.ts';
import type { TileDef } from '../model/tile.ts';
import { APART } from '../tolerances.ts';
import { replaceGroup, shifted } from './changeGroup.ts';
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
  const toGroup = rotation<'tile', 'group'>(def.turn ?? radians(0));
  const measured: Group = {
    kind: 'measured',
    id,
    toCanvas: at,
    tiles: [{ id: tile, def: def.id, toGroup }],
    joins: [],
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
 * Copies a group with everything that is linked to it, so that a copy has the same strips as its original. It goes to the end
 * of the list, a step away from the original, or as many steps as it takes until none of its tiles lies exactly on another
 * one. It is painted like the original, and gets no crop points.
 */
export function copyGroup(design: Design, id: GroupId, newId: () => string): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!index.hasGroup(id)) return err({ kind: 'notFound' });
  const connected = new Set(index.surface(id).groups);
  const others = design.groups.filter((group) => connected.has(group.id) && group.id !== id);
  const originals = [...others, index.group(id)];
  const tiles = originals.flatMap((group) => index.tiles(group.id));
  const ids = new Map(tiles.map((tile) => [tile.id, tileId(newId())]));
  const renamed = <T extends { readonly id: TileId }>(tile: T): T => ({
    ...tile,
    id: ids.get(tile.id) ?? tile.id,
  });
  const copyJoin = ({ a, b }: Join): Join => ({
    a: { ...a, tile: ids.get(a.tile) ?? a.tile },
    b: { ...b, tile: ids.get(b.tile) ?? b.tile },
  });
  const step = freeSpotFor(index, tiles);
  const copies = originals.map((original): Group => {
    const copy = changeJoins(
      changeTiles(shifted(original, step), (all) => all.map(renamed)),
      (joins) => joins.map(copyJoin),
    );
    return { ...copy, id: groupId(newId()) };
  });
  const links = design.links.filter(({ a }) => ids.has(a.tile)).map(copyJoin);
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
  return ok({
    ...design,
    colors,
    groups: [...design.groups, ...copies],
    links: links.length > 0 ? [...design.links, ...links] : design.links,
  });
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
  links: [],
  crop: { ...design.crop, points: [] },
  colors: [],
});

/** How far to move a copy of some tiles. */
function freeSpotFor(index: DesignIndex, tiles: readonly PlacedTile[]): Point<'canvas'> {
  const centre = (tile: PlacedTile) => apply(index.toCanvas(tile), { x: 0, y: 0 });
  const copied = tiles.map(centre);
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
