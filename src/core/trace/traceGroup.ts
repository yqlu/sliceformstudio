import type { GroupId, TileDefId } from '../brand.ts';
import type { Design, StripSettings } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import type { Strand } from '../pattern/strand.ts';
import { Crossings, findConflicts } from './crossings.ts';
import { sectionsOfStrips } from './sections.ts';
import type { TracedGroup } from './strip.ts';
import { strandsToTrace } from './tileStrands.ts';
import { traceStrips } from './traceStrips.ts';

/** Uncropped strands of each definition. The app passes generated ones, tests pass the ones a file stored. */
export type StrandTable = ReadonlyMap<TileDefId, readonly Strand[]>;

export type TraceSettings = Pick<StripSettings, 'thickness' | 'extension'>;

/**
 * Merges nearly parallel segments, crops, then traces. Tiles with strands of their own use those instead of
 * the ones in the table.
 */
export function traceGroup(design: Design, group: GroupId, strands: StrandTable): TracedGroup {
  const index = indexDesign(design);
  const tiles = strandsToTrace(index, group, strands);
  const strips = traceStrips(index, group, tiles, design.settings.extension);
  const byId = new Map(tiles.map((tile) => [tile.placed.id, tile]));
  return {
    group,
    strips,
    strands: new Map(tiles.map((tile) => [tile.placed.id, tile.strands])),
    conflicts: findConflicts(new Crossings(index, byId, sectionsOfStrips(strips, byId))),
  };
}
