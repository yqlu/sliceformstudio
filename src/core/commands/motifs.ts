import { err, ok, type Result, type TileDefId } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { sameData } from '../model/sameData.ts';
import type { Motif } from '../model/tile.ts';
import type { CommandError } from './command.ts';

/**
 * Every copy gets the strands of the new motif, and inferred tiles next to one follow. Groups stay the same ones, so that the
 * canvas knows that it only has to draw strands again. A definition that has the motif already isn't touched.
 *
 * It takes any motif, also one whose strands leave the tile. Files can have those, and adjusting lines can end with one.
 * Whoever lets people set a motif asks `strandsInside`, and says so.
 */
export function setMotifs(
  design: Design,
  motifs: readonly { readonly def: TileDefId; readonly motif: Motif }[],
): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!motifs.every(({ def }) => index.hasDef(def))) return err({ kind: 'notFound' });
  const wanted = new Map(motifs.map(({ def, motif }) => [def, motif]));
  const isChanged = ([def, motif]: readonly [TileDefId, Motif]) => !sameData(index.def(def).motif, motif);
  if (![...wanted].some(isChanged)) return ok(design);
  const palette = design.palette.map((def) => {
    const motif = wanted.get(def.id);
    return motif && isChanged([def.id, motif]) ? { ...def, motif } : def;
  });
  return ok({ ...design, palette });
}
