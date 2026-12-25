import type { GroupId, TileDefId, TileId } from '../brand.ts';
import { assertNever, defined } from '../brand.ts';
import { placeLine } from '../geometry/segment.ts';
import { type Affine, compose } from '../geometry/space.ts';
import type { Line } from '../geometry/vector.ts';
import type { Design, EdgeRef, ExactTile, Group, Join, MeasuredTile } from './design.ts';
import { matchGroup, toGroupOf } from './exactGroup.ts';
import { knownShapeOf } from './exactShape.ts';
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
 * Lookups over one Design. Whoever only reads a design does it here, and then it is the same for measured and exact
 * groups. Apart from this, only code that makes or changes groups knows how they store positions and joins.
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

/**
 * How many indexes are kept. One takes 1.5 MB for a design with 1,160 tiles, and 3 ms to build. If each lived as long as
 * its design, those of all undo steps would fill the memory.
 */
const KEPT = 8;
/** The one that was used last is at the end. */
const recent = new Map<Design, DesignIndex>();

/** The index of a design, built once as long as only a few other designs are looked at in between. */
export function indexDesign(design: Design): DesignIndex {
  const index = recent.get(design) ?? new DesignIndex(design);
  recent.delete(design);
  recent.set(design, index);
  const [oldest] = recent.keys();
  if (oldest && recent.size > KEPT) recent.delete(oldest);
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
        return {
          id: tile.id,
          tile,
          def,
          group,
          position,
          toGroup: toGroupOf(tile, knownShapeOf(def), group.ring),
        };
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
      return matchGroup(group, (id) => defined(defs.get(id), `tile definition ${id}`)).joins;
    default:
      return assertNever(group);
  }
}
