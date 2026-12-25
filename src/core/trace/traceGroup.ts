import type { GroupId, Result, TileDefId } from '../brand.ts';
import type { Design, StripSettings } from '../model/design.ts';
import type { Strand } from '../pattern/strand.ts';
import type { TracedGroup, TraceError } from './strip.ts';

/** Uncropped strands of each definition. The app passes generated ones, tests pass the ones a file stored. */
export type StrandTable = ReadonlyMap<TileDefId, readonly Strand[]>;

/** Merges nearly parallel segments, crops, then traces. */
export function traceGroup(
  _design: Design,
  _group: GroupId,
  _strands: StrandTable,
): Result<TracedGroup, TraceError> {
  throw new Error('Not implemented');
}

export type TraceSettings = Pick<StripSettings, 'thickness' | 'extension'>;
