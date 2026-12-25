import type { GroupId, TileDefId, TileId } from '../brand.ts';
import { assertNever, defined } from '../brand.ts';
import { placeLine } from '../geometry/segment.ts';
import { type Affine, compose } from '../geometry/space.ts';
import type { Line } from '../geometry/vector.ts';
import type { Design, EdgeRef, ExactTile, Group, Join, MeasuredTile } from './design.ts';
import { exactEdges, matchEdges, toGroupOf } from './exactGroup.ts';
import { isKnown, type KnownShape } from './exactShape.ts';
import { shapeEdges } from './shape.ts';
import type { TileDef } from './tile.ts';

export interface PlacedTile {
  readonly id: TileId;
  readonly tile: MeasuredTile | ExactTile;
  readonly def: TileDef;
  readonly group: Group;
  /** Position in the group. Strip numbers depend on it. */
  readonly position: number;
  readonly toGroup: Affine<'tile', 'group'>;
}

export interface ResolvedJoin extends Join {
  readonly planar: boolean;
}

/**
 * Lookups over one Design. It is the only code that knows how a group stores positions and joins, so
 * everything else works the same for measured and exact groups.
 *
 * Expects a valid design (see validateDesign) and throws on ids that don't exist.
 */
export class DesignIndex {
  readonly design: Design;
  readonly #defs: ReadonlyMap<TileDefId, TileDef>;
  readonly #groups: ReadonlyMap<GroupId, Group>;
  readonly #tiles = new Map<TileId, PlacedTile>();
  readonly #tilesByGroup = new Map<GroupId, readonly PlacedTile[]>();
  readonly #joinsByGroup = new Map<GroupId, readonly ResolvedJoin[]>();
  readonly #partners = new Map<string, { readonly edge: EdgeRef; readonly planar: boolean }>();

  constructor(design: Design) {
    this.design = design;
    this.#defs = new Map(design.palette.map((def) => [def.id, def]));
    this.#groups = new Map(design.groups.map((group) => [group.id, group]));
    for (const group of design.groups) {
      const tiles = placeTiles(group, this.#defs);
      this.#tilesByGroup.set(group.id, tiles);
      for (const tile of tiles) this.#tiles.set(tile.id, tile);
      const joins = resolveJoins(group, this.#defs);
      this.#joinsByGroup.set(group.id, joins);
      for (const { a, b, planar } of joins) {
        this.#partners.set(edgeKey(a), { edge: b, planar });
        this.#partners.set(edgeKey(b), { edge: a, planar });
      }
    }
  }

  def(id: TileDefId): TileDef {
    return defined(this.#defs.get(id), `tile definition ${id}`);
  }
  group(id: GroupId): Group {
    return defined(this.#groups.get(id), `group ${id}`);
  }
  tile(id: TileId): PlacedTile {
    return defined(this.#tiles.get(id), `tile ${id}`);
  }
  /** In group order. */
  tiles(group: GroupId): readonly PlacedTile[] {
    return defined(this.#tilesByGroup.get(group), `group ${group}`);
  }
  joins(group: GroupId): readonly ResolvedJoin[] {
    return defined(this.#joinsByGroup.get(group), `group ${group}`);
  }
  /** The edge that this one is joined to. */
  partner(edge: EdgeRef): { readonly edge: EdgeRef; readonly planar: boolean } | undefined {
    return this.#partners.get(edgeKey(edge));
  }
  hasTile(id: TileId): boolean {
    return this.#tiles.has(id);
  }
  hasDef(id: TileDefId): boolean {
    return this.#defs.has(id);
  }
  hasGroup(id: GroupId): boolean {
    return this.#groups.has(id);
  }
  toCanvas(tile: PlacedTile): Affine<'tile', 'canvas'> {
    return compose(tile.group.toCanvas, tile.toGroup);
  }
}

const indexes = new WeakMap<Design, DesignIndex>();

/** The index of a design, built once. */
export function indexDesign(design: Design): DesignIndex {
  let index = indexes.get(design);
  if (!index) {
    index = new DesignIndex(design);
    indexes.set(design, index);
  }
  return index;
}

/** In group order, and then in the order within each group. */
export const allTiles = (index: DesignIndex): readonly PlacedTile[] =>
  index.design.groups.flatMap((group) => index.tiles(group.id));

export const edgeOf = (index: DesignIndex, { tile, edge }: EdgeRef): Line<'tile'> =>
  defined(shapeEdges(index.tile(tile).def.shape)[edge], 'edge');

/** Stays the same when the group is moved or turned. */
export const edgeInGroup = (index: DesignIndex, edge: EdgeRef): Line<'group'> =>
  placeLine(index.tile(edge.tile).toGroup, edgeOf(index, edge));

export const edgeKey = (edge: EdgeRef): string => `${edge.tile}/${edge.edge}`;

function placeTiles(group: Group, defs: ReadonlyMap<TileDefId, TileDef>): readonly PlacedTile[] {
  const defOf = (tile: TileDefId) => defined(defs.get(tile), `tile definition ${tile}`);
  switch (group.kind) {
    case 'measured':
      return group.tiles.map((tile, position) => ({
        id: tile.id,
        tile,
        def: defOf(tile.def),
        group,
        position,
        toGroup: tile.toGroup,
      }));
    case 'exact':
      return group.tiles.map((tile, position) => {
        const def = defOf(tile.def);
        return { id: tile.id, tile, def, group, position, toGroup: toGroupOf(tile, known(def), group.ring) };
      });
    default:
      return assertNever(group);
  }
}

function resolveJoins(group: Group, defs: ReadonlyMap<TileDefId, TileDef>): readonly ResolvedJoin[] {
  return [
    ...planarJoinsOf(group, defs).map((join) => ({ ...join, planar: true })),
    ...group.nonPlanarJoins.map((join) => ({ ...join, planar: false })),
  ];
}

function planarJoinsOf(group: Group, defs: ReadonlyMap<TileDefId, TileDef>): readonly Join[] {
  switch (group.kind) {
    case 'measured':
      return group.planarJoins;
    case 'exact':
      return matchEdges(
        group.tiles.map((tile) => {
          const def = defined(defs.get(tile.def), `tile definition ${tile.def}`);
          return { id: tile.id, edges: exactEdges(tile, known(def), group.ring) };
        }),
      ).joins;
    default:
      return assertNever(group);
  }
}

function known({ id, shape }: TileDef): KnownShape {
  if (isKnown(shape)) return shape;
  throw new Error(`Tile definition ${id} is in an exact group but has a measured shape`);
}
