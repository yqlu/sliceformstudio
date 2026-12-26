import type { GroupId } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { DesignStrands, type StrandTable, strandsIn } from '../pattern/strandsIn.ts';
import type { TracedGroup } from './strip.ts';
import { partnersOn } from './surfaceTiles.ts';
import { strandsToTrace } from './tileStrands.ts';
import { traceStrips } from './traceStrips.ts';

interface TraceOptions {
  /** Strands of definitions, in place of those that their motifs make. */
  readonly stored?: StrandTable;
  /** Also lists what a crop cuts off and nothing holds, although it isn't a strip. */
  readonly withScraps?: boolean;
}

/** Traces the surface that a group is on. Merges nearly parallel segments and crops before. */
export function traceGroup(
  design: Design,
  group: GroupId,
  { stored, withScraps = false }: TraceOptions = {},
): TracedGroup {
  const index = indexDesign(design);
  const surface = index.surface(group);
  const strands = stored ? new DesignStrands(index, stored) : strandsIn(index);
  const tiles = strandsToTrace(index, surface, strands);
  return {
    group: surface.groups[0],
    strands: new Map(tiles.map((tile) => [tile.placed.id, tile.strands])),
    ...traceStrips(index, partnersOn(index, surface), tiles, design.settings.extension, withScraps),
  };
}
