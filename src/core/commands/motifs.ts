import { err, ok, type Result, type TileDefId } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { sameData } from '../model/sameData.ts';
import type { Motif } from '../model/tile.ts';
import type { CommandError } from './command.ts';
import { allTiles } from './groups.ts';
import { inferAgain } from './infer.ts';
import { replaceStrands } from './replaceStrands.ts';

/**
 * Every copy gets the strands of the new motif, also those that had strands of their own. Inferred tiles next
 * to a copy are inferred again. A definition that has the motif already isn't touched, and neither are its
 * copies.
 */
export function setMotifs(
  design: Design,
  motifs: readonly { readonly def: TileDefId; readonly motif: Motif }[],
): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!motifs.every(({ def }) => index.hasDef(def))) return err({ kind: 'notFound' });
  const wanted = new Map(motifs.map(({ def, motif }) => [def, motif]));
  const changed = new Map([...wanted].filter(([def, motif]) => !sameData(index.def(def).motif, motif)));
  if (changed.size === 0) return ok(design);
  const palette = design.palette.map((def) => {
    const motif = changed.get(def.id);
    return motif ? { ...def, motif } : def;
  });
  const copies = allTiles(index).filter(({ def }) => changed.has(def.id));
  const edited = replaceStrands(design, new Map(copies.map(({ id }) => [id, null])), palette);
  return ok(inferAgain(edited, new Set(copies.map(({ id }) => id))));
}
