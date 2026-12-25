import type { GroupId } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import type { TracedGroup } from './strip.ts';
import { partnersOn } from './surfaceTiles.ts';
import { type StrandTable, strandsToTrace } from './tileStrands.ts';
import { traceStrips } from './traceStrips.ts';

export type { StrandTable } from './tileStrands.ts';

/**
 * Traces the surface that a group is on. Merges nearly parallel segments and crops before. Tiles with strands of their own use those instead of
 * the ones in the table.
 */
export function traceGroup(design: Design, group: GroupId, strands: StrandTable): TracedGroup {
  const index = indexDesign(design);
  const surface = index.surface(group);
  const tiles = strandsToTrace(index, surface, strands);
  return {
    group: surface.groups[0],
    strands: new Map(tiles.map((tile) => [tile.placed.id, tile.strands])),
    ...traceStrips(index, partnersOn(index, surface), tiles, design.settings.extension),
  };
}
