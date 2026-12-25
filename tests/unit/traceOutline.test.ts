import { expect, test } from 'vitest';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { OutlineCache } from '../../src/core/trace/outlineCache.ts';
import { corpusText, DESIGNS, recordedDesign, recordedOutlines } from '../support/recordings.ts';
import { openStored, traceAll, worstOutline } from '../support/trace.ts';

test.each(DESIGNS)('%s has the recorded outlines', (name) => {
  const { design, storedStrands } = openStored(corpusText(name));
  expect(design.settings).toEqual(recordedDesign(name).settings);
  // The legacy app also shares its cache between groups.
  const cache = new OutlineCache();
  const outlines = traceAll(design, storedStrands).map((group) => outlineStrips(design, group, cache));
  const { distance, at } = worstOutline(outlines, recordedOutlines(name));
  // Recordings have 3 decimals.
  expect(distance, at).toBeLessThan(0.002);
});
