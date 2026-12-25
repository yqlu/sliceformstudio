import { colorGroupId, groupId, type TileId, tileDefId, tileId } from '../brand.ts';
import type { Design, EdgeRef, ExactTile, Group, Join, MeasuredTile } from '../model/design.ts';
import { changeJoins, changeTiles } from '../model/group.ts';

/** Makes an id for everything in a design, by its place. */
interface Naming {
  readonly def: (place: number) => string;
  readonly group: (place: number) => string;
  readonly tile: (group: number, place: number) => string;
  readonly color: (place: number) => string;
}

export const BY_PLACE: Naming = {
  def: String,
  group: String,
  color: String,
  tile: (group, place) => `${group}.${place}`,
};

/**
 * Names everything by its place, from 0. The tile "2.15" is groups[2].tiles[15]. So a design always gives the same file,
 * whatever its ids are, and adding tiles to one group doesn't rename those of the others.
 */
export const withIdsByPlace = (design: Design): Design => renamed(design, BY_PLACE);

/** Later, `newId` could come up with an id that is in the file. It doesn't return the same one twice. */
export const withNewIds = (design: Design, newId: () => string): Design =>
  renamed(design, { def: newId, group: newId, color: newId, tile: newId });

/** Ids that nothing in the design has stay as they are. */
function renamed(design: Design, name: Naming): Design {
  const { palette, groups, links, crop, colors } = design;
  const defs = new Map(palette.map(({ id }, i) => [id, tileDefId(name.def(i))]));
  const tiles = new Map(
    groups.flatMap((group, g) => group.tiles.map(({ id }, t) => [id, tileId(name.tile(g, t))] as const)),
  );
  const onTile = <T extends { readonly tile: TileId }>(ref: T): T => ({
    ...ref,
    tile: tiles.get(ref.tile) ?? ref.tile,
  });
  const join = ({ a, b }: Join): Join => ({ a: onTile<EdgeRef>(a), b: onTile<EdgeRef>(b) });
  const placed = <T extends MeasuredTile | ExactTile>(tile: T): T => ({
    ...tile,
    id: tiles.get(tile.id) ?? tile.id,
    def: defs.get(tile.def) ?? tile.def,
  });
  const inGroup = (group: Group, g: number): Group => {
    const withTiles = changeTiles(group, (all) => all.map(placed));
    return { ...changeJoins(withTiles, (joins) => joins.map(join)), id: groupId(name.group(g)) };
  };
  return {
    ...design,
    palette: palette.map((def) => ({ ...def, id: defs.get(def.id) ?? def.id })),
    groups: groups.map(inGroup),
    links: links.map(join),
    crop: {
      ...crop,
      points: crop.points.map((point) =>
        point.kind === 'edgeMidpoint' ? { ...point, edge: onTile(point.edge) } : onTile(point),
      ),
    },
    colors: colors.map((color, i) => ({
      ...color,
      id: colorGroupId(name.color(i)),
      strips: color.strips.map((strip) => strip.map(onTile)),
    })),
  };
}
