import { defined, edgeIndex, type TileDefId, type TileId } from '../brand.ts';
import { allTiles, type DesignIndex, type PlacedTile } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import { isDrawn, type TileDef } from '../model/tile.ts';
import { type Filled, fillTile } from './fill.ts';
import { generateStrands } from './generate.ts';
import { type EdgeEnd, edgeEnds, type Strand } from './strand.ts';

/** The strands that several tiles have in common: all copies of a definition, or inferred ones with the same surroundings. */
export interface SharedStrands extends Filled {
  /** Different for each of them in a design. It stays the same when motifs change, but not always when tiles do. */
  readonly id: string;
  readonly def: TileDef;
}

/** Strands of definitions that aren't generated: tests pass those that a file stored. */
export type StrandTable = ReadonlyMap<TileDefId, readonly Strand[]>;

/** Uncropped strands of every tile. Nothing else tells what an inferred one has, because that depends on its neighbors. */
export class DesignStrands {
  readonly #index: DesignIndex;
  readonly #drawn: ReadonlyMap<TileDefId, SharedStrands>;
  readonly #inferred: ReadonlyMap<TileId, SharedStrands>;

  constructor(index: DesignIndex, stored: StrandTable | null) {
    this.#index = index;
    this.#drawn = new Map(
      index.design.palette.filter(isDrawn).map((def) => {
        const strands = stored ? (stored.get(def.id) ?? []) : generateStrands(def);
        return [def.id, { id: def.id, def, strands, whyEmpty: null }];
      }),
    );
    this.#inferred = this.#infer();
  }

  of(id: TileId): SharedStrands {
    const inferred = this.#inferred.get(id);
    return inferred ?? defined(this.#drawn.get(this.#index.tile(id).def.id), 'drawn definition');
  }

  /** Those of all definitions that aren't inferred, and those that inferred tiles have. */
  get all(): readonly SharedStrands[] {
    return [...this.#drawn.values(), ...new Set(this.#inferred.values())];
  }

  /**
   * An inferred tile goes by its direct neighbors that aren't inferred themselves, over joins and links. So nobody has to say
   * which one comes first, and only what is next to a tile can change it.
   */
  #infer(): ReadonlyMap<TileId, SharedStrands> {
    if (this.#index.design.palette.every(isDrawn)) return new Map();
    const known = new Map<string, SharedStrands>();
    const endsOf = new Map<TileDefId, readonly (readonly EdgeEnd[])[]>();
    const endsOn = ({ def, strands }: SharedStrands, edge: number): readonly EdgeEnd[] => {
      const ends = endsOf.get(def.id) ?? edgeEnds(strands, shapeEdges(def.shape).length);
      endsOf.set(def.id, ends);
      return ends[edge] ?? [];
    };
    const inferred = allTiles(this.#index).filter(({ def }) => !isDrawn(def));
    return new Map(
      inferred.map((tile) => {
        const across = this.#across(tile);
        const surroundings = across.map((next) => (next ? `${next.of.id}/${next.edge}` : '-'));
        const key = [tile.def.id, ...surroundings].join(' ');
        const shared = known.get(key) ?? {
          id: `${tile.def.id}-${known.size}`,
          def: tile.def,
          ...fillTile(
            tile.def.shape,
            across.map((next) => (next ? endsOn(next.of, next.edge) : [])),
          ),
        };
        known.set(key, shared);
        return [tile.id, shared];
      }),
    );
  }

  /** For each edge of a tile, what it is joined to. null if that is nothing or another inferred tile. */
  #across({
    id,
    def,
  }: PlacedTile): readonly ({ readonly of: SharedStrands; readonly edge: number } | null)[] {
    return shapeEdges(def.shape).map((_, i, { length }) => {
      const partner = this.#index.partner({ tile: id, edge: edgeIndex(i, length) })?.edge;
      const of = partner && this.#drawn.get(this.#index.tile(partner.tile).def.id);
      return of ? { of, edge: partner.edge } : null;
    });
  }
}

const known = new WeakMap<DesignIndex, DesignStrands>();

/** The strands that the motifs of a design make, worked out once per index. */
export function strandsIn(index: DesignIndex): DesignStrands {
  const strands = known.get(index) ?? new DesignStrands(index, null);
  known.set(index, strands);
  return strands;
}
