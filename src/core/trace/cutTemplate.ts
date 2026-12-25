import type { StripSettings } from '../model/design.ts';
import type { CutLine, StripLengths } from './strip.ts';

/** The strips laid out one below the other, as lines for a cutter. */
export function cutTemplate(_strips: readonly StripLengths[], _settings: StripSettings): readonly CutLine[] {
  throw new Error('Not implemented');
}
