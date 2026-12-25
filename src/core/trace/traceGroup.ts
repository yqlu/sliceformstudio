import type { GroupId } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import type { TracedGroup } from './strip.ts';
import { type StrandTable, strandsToTrace } from './tileStrands.ts';
import { traceStrips } from './traceStrips.ts';

export type { StrandTable } from './tileStrands.ts';

/**
 * Merges nearly parallel segments, crops, then traces. Tiles with strands of their own use those instead of
 * the ones in the table.
 */
export function traceGroup(design: Design, group: GroupId, strands: StrandTable): TracedGroup {
  const index = indexDesign(design);
  const tiles = strandsToTrace(index, group, strands);
  return {
    group,
    strands: new Map(tiles.map((tile) => [tile.placed.id, tile.strands])),
    ...traceStrips(index, group, tiles, design.settings.extension),
  };
}
