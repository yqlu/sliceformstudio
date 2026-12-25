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
import { type Affine, apply, compose, type Point, rotation, translation } from '../geometry/space.ts';
import type { Design, Group, Join, MeasuredGroup } from '../model/design.ts';
import { type DesignIndex, indexDesign, type ResolvedJoin } from '../model/designIndex.ts';
import { shapeVertices } from '../model/shape.ts';
import type { TileDef } from '../model/tile.ts';
import type { CommandError } from './command.ts';
import { edgeInGroup, lieOnEachOther } from './edges.ts';
import { forgetTiles } from './references.ts';

/** A group with its positions and joins written out, however the design stores them. */
export function measuredGroup(index: DesignIndex, id: GroupId): MeasuredGroup {
  const joins = index.joins(id);
  const plain = ({ a, b }: ResolvedJoin): Join => ({ a, b });
  return {
    kind: 'measured',
    id,
    toCanvas: index.group(id).toCanvas,
    tiles: index.tiles(id).map(({ tile, toGroup }) => ({
      id: tile.id,
      def: tile.def,
      ...(tile.ownStrands ? { ownStrands: tile.ownStrands } : {}),
      toGroup,
    })),
    planarJoins: joins.filter((join) => join.planar).map(plain),
    nonPlanarJoins: joins.filter((join) => !join.planar).map(plain),
  };
}

export const singleTile = (
  { id: def, turn = radians(0) }: TileDef,
  toCanvas: Affine<'group', 'canvas'>,
  newId: () => string,
): { readonly tile: TileId; readonly group: MeasuredGroup } => {
  const tile = tileId(newId());
  return {
    tile,
    group: {
      kind: 'measured',
      id: groupId(newId()),
      toCanvas,
      tiles: [{ id: tile, def, toGroup: rotation(turn) }],
      planarJoins: [],
      nonPlanarJoins: [],
    },
  };
};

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

/**
 * Copies land this far right and down of the original, as a part of its width and height on the canvas. The
 * legacy app picks 0.2 to 0.3 at random and measures on the screen, so there it also depends on the zoom.
 */
const COPY_SHIFT = 0.25;

/** The copy goes to the end of the list. It gets no crop points and no colors. */
export function copyGroup(design: Design, id: GroupId, newId: () => string): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!index.hasGroup(id)) return err({ kind: 'notFound' });
  const original = measuredGroup(index, id);
  const ids = new Map(original.tiles.map((tile) => [tile.id, tileId(newId())]));
  const renamed = (tile: TileId): TileId => ids.get(tile) ?? tile;
  const copyJoin = ({ a, b }: Join): Join => ({
    a: { ...a, tile: renamed(a.tile) },
    b: { ...b, tile: renamed(b.tile) },
  });
  // Edges that touch can be joined with planar mode off. In a copy such a join counts as planar again.
  const touches = ({ a, b }: Join) => lieOnEachOther(edgeInGroup(index, a), edgeInGroup(index, b));
  const size = sizeOnCanvas(index, id);
  const copy: MeasuredGroup = {
    ...shifted(original, { x: size.width * COPY_SHIFT, y: size.height * COPY_SHIFT }),
    id: groupId(newId()),
    tiles: original.tiles.map((tile) => ({ ...tile, id: renamed(tile.id) })),
    planarJoins: [...original.planarJoins, ...original.nonPlanarJoins.filter(touches)].map(copyJoin),
    nonPlanarJoins: original.nonPlanarJoins.filter((join) => !touches(join)).map(copyJoin),
  };
  return ok({ ...design, groups: [...design.groups, copy] });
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

/** Puts any number of groups in the place of one. */
export const replaceGroup = (design: Design, id: GroupId, replacement: readonly Group[]): Design => ({
  ...design,
  groups: design.groups.flatMap((group) => (group.id === id ? replacement : [group])),
});

export const shifted = (group: MeasuredGroup, by: Point<'canvas'>): MeasuredGroup => ({
  ...group,
  toCanvas: compose(translation<'canvas'>(by.x, by.y), group.toCanvas),
});

function sizeOnCanvas(index: DesignIndex, id: GroupId): { readonly width: number; readonly height: number } {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const tile of index.tiles(id)) {
    const place = index.toCanvas(tile);
    for (const vertex of shapeVertices(tile.def.shape)) {
      const { x, y } = apply(place, vertex);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { width: right - left, height: bottom - top };
}
