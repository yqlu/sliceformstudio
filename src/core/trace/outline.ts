import type { Design } from '../model/design.ts';
import type { StripOutline, TracedGroup } from './strip.ts';

/** One outline per strip, in strip order. */
export function outlineStrips(_design: Design, _traced: TracedGroup): readonly StripOutline[] {
  throw new Error('Not implemented');
}
