import { expect, test } from 'vitest';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { OutlineCache } from '../../src/core/trace/outlineCache.ts';
import { corpusText, DESIGNS, recordedDesign } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';
import { expectRecordedOutlines } from '../support/traceOutlines.ts';

test.each(DESIGNS)('%s has the recorded outlines', (name) => {
  const { design, storedStrands } = openStored(corpusText(name));
  expect(design.settings).toEqual(recordedDesign(name).settings);
  // The legacy app also shares its cache between groups.
  const cache = new OutlineCache();
  const outlines = traceAll(design, storedStrands).map((group) => outlineStrips(design, group, cache));
  // Recordings have 3 decimals.
  expectRecordedOutlines(name, outlines, 0.002);
});
