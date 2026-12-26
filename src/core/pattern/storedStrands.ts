import { defined, type TileDefId, type TileId, tileDefId } from '../brand.ts';
import { apply, invert } from '../geometry/space.ts';
import type { Design } from '../model/design.ts';
import { indexDesign, type PlacedTile } from '../model/designIndex.ts';
import { changeTiles } from '../model/group.ts';
import { type CustomTemplate, isDrawn, type TileDef, type TileShape } from '../model/tile.ts';
import { templateFrame } from './customTemplate.ts';
import { matchStrands, type Strand } from './strand.ts';
import { type StrandTable, strandsIn } from './strandsIn.ts';

export interface WithStoredStrands {
  readonly design: Design;
  /** Those of the new definitions, exactly as they were stored. */
  readonly strands: StrandTable;
}

/**
 * Some old files have strands for single tiles. Where neither the motif of a tile nor its neighbors give the same ones, it gets
 * a definition of its own with a Custom motif, right after the one that it had. Tiles with the same strands share it.
 */
export function withStoredStrands(
  design: Design,
  stored: ReadonlyMap<TileId, readonly Strand[]>,
  newId: () => string,
): WithStoredStrands {
  const strands = new Map<TileDefId, readonly Strand[]>();
  const left = new Map([...stored].filter(([, own]) => own.length > 0));
  let now = design;
  // A new definition can change what the inferred tiles next to its copies have.
  for (;;) {
    const index = indexDesign(now);
    const others = [...left.keys()]
      .map((id) => index.tile(id))
      .filter(({ id }) => !sameStrands(defined(left.get(id), 'strands'), strandsIn(index).of(id).strands));
    const drawn = others.filter(({ def }) => isDrawn(def));
    const wrong = drawn.length > 0 ? drawn : others;
    if (wrong.length === 0) return { design: now, strands };
    now = withOwnDefinitions(now, wrong, left, (def, own) => {
      const id = tileDefId(newId());
      strands.set(id, own);
      return {
        ...def,
        id,
        motif: { kind: 'custom', templates: own.map((one) => asTemplate(def.shape, one)) },
      };
    });
    for (const { id } of wrong) left.delete(id);
  }
}

function withOwnDefinitions(
  design: Design,
  tiles: readonly PlacedTile[],
  stored: ReadonlyMap<TileId, readonly Strand[]>,
  makeDef: (def: TileDef, own: readonly Strand[]) => TileDef,
): Design {
  const made: { readonly from: TileDefId; readonly def: TileDef; readonly own: readonly Strand[] }[] = [];
  const defOf = new Map<TileId, TileDefId>();
  for (const { id, def } of tiles) {
    const own = defined(stored.get(id), 'strands');
    let shared = made.find((other) => other.from === def.id && sameStrands(other.own, own));
    if (!shared) {
      shared = { from: def.id, def: makeDef(def, own), own };
      made.push(shared);
    }
    defOf.set(id, shared.def.id);
  }
  return {
    ...design,
    palette: design.palette.flatMap((def) => [
      def,
      ...made.filter(({ from }) => from === def.id).map((one) => one.def),
    ]),
    groups: design.groups.map((group) =>
      changeTiles(group, (all) => all.map((tile) => ({ ...tile, def: defOf.get(tile.id) ?? tile.def }))),
    ),
  };
}

/** Whatever their order. */
const sameStrands = (a: readonly Strand[], b: readonly Strand[]): boolean =>
  a.length === b.length && matchStrands(a, b).every((match) => match !== null);

/** A pattern of a Custom motif that draws nothing but this strand. */
function asTemplate(shape: TileShape, { start, end, vertices }: Strand): CustomTemplate {
  const pair = { start: defined(start.edge, 'edge'), end: defined(end.edge, 'edge'), flipped: false };
  const edges = { kind: 'manual', pairs: [pair] } as const;
  const startOffset = start.proportion - 0.5;
  const toFrame = invert(templateFrame(shape, { edges, startOffset }));
  return {
    edges,
    startOffset,
    endOffset: end.proportion - 0.5,
    symmetry: 'none',
    controlPoints: vertices.slice(1, -1).map((corner) => apply(toFrame, corner)),
  };
}
