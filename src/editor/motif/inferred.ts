import type { TileDefId } from '../../core/brand.ts';
import { execute } from '../../core/commands/execute.ts';
import type { Design } from '../../core/model/design.ts';
import { allTiles, indexDesign } from '../../core/model/designIndex.ts';
import type { TileDef } from '../../core/model/tile.ts';
import type { WhyEmpty } from '../../core/pattern/fill.ts';
import type { Strand } from '../../core/pattern/strand.ts';
import { strandsIn } from '../../core/pattern/strandsIn.ts';

/** What inferring gives the copies of a tile. */
export interface InferredCopies {
  readonly all: number;
  /** How many are empty, and why. Only reasons that there are. */
  readonly empty: ReadonlyMap<WhyEmpty, number>;
  /** The strands of the first copy that has some. */
  readonly example: readonly Strand[];
}

export function inferredCopies(design: Design, def: TileDefId): InferredCopies {
  const index = indexDesign(design);
  const strands = strandsIn(index);
  const copies = allTiles(index).filter((placed) => placed.def.id === def);
  const filled = copies.map(({ id }) => strands.of(id));
  const empty = new Map<WhyEmpty, number>();
  for (const { whyEmpty } of filled) if (whyEmpty) empty.set(whyEmpty, (empty.get(whyEmpty) ?? 0) + 1);
  const example = filled.find(({ whyEmpty }) => !whyEmpty)?.strands ?? [];
  return { all: copies.length, empty, example };
}

/** What inferring would give one of the copies of a tile, whatever its motif is now. */
export function inferredExample(design: Design, { id }: TileDef): readonly Strand[] {
  const inferred = execute(
    { ...design, colors: [] },
    { kind: 'setMotifs', motifs: [{ def: id, motif: { kind: 'infer' } }] },
    noNewIds,
  );
  return inferred.ok ? inferredCopies(inferred.value, id).example : [];
}

const noNewIds = (): never => {
  throw new Error('Another motif adds nothing that needs an id');
};
