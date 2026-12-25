import type { TileDefId } from '../../core/brand.ts';
import { execute } from '../../core/commands/execute.ts';
import { unpairedTiles } from '../../core/commands/infer.ts';
import type { Design } from '../../core/model/design.ts';
import { allTiles, indexDesign, type PlacedTile } from '../../core/model/designIndex.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { placeStrands } from '../../core/pattern/place.ts';
import type { Strand } from '../../core/pattern/strand.ts';

/** What inferring gave the copies of a tile. */
export interface InferredCopies {
  readonly all: number;
  /** Empty, because the strands around them can't be paired up. */
  readonly unpaired: number;
  /** Empty, because no strand ends at them. */
  readonly alone: number;
  /** The strands of the first copy that has some. */
  readonly example: readonly Strand[];
}

export function inferredCopies(design: Design, def: TileDefId): InferredCopies {
  const copies = allTiles(indexDesign(design)).filter((placed) => placed.def.id === def);
  const unpaired = new Set(unpairedTiles(design));
  const empty = copies.filter(({ tile }) => !tile.ownStrands?.length);
  return {
    all: copies.length,
    unpaired: empty.filter(({ id }) => unpaired.has(id)).length,
    alone: empty.filter(({ id }) => !unpaired.has(id)).length,
    example: strandsOf(copies.find(({ tile }) => tile.ownStrands?.length)),
  };
}

const strandsOf = (placed: PlacedTile | undefined): readonly Strand[] =>
  placed?.tile.ownStrands ? placeStrands(placed.def.shape, placed.tile.ownStrands) : [];

/** What inferring would give one of the copies of a tile, whatever its motif is now. */
export function inferredExample(design: Design, { id }: TileDef): readonly Strand[] {
  let inferred = design;
  for (const command of [
    { kind: 'setMotifs', motifs: [{ def: id, motif: { kind: 'infer' } }] },
    { kind: 'inferMotifs' },
  ] as const) {
    const result = execute(inferred, command, noNewIds);
    if (!result.ok) return [];
    inferred = result.value;
  }
  return inferredCopies(inferred, id).example;
}

const noNewIds = (): never => {
  throw new Error('Inferring adds nothing that needs an id');
};
