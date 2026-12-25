import { expect, test } from 'vitest';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { corpusText, DESIGNS, recordedDesign } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';
import { expectRecordedOutlines } from '../support/traceOutlines.ts';

test.each(DESIGNS)('%s has the recorded outlines', (name) => {
  const { design, storedStrands } = openStored(corpusText(name));
  expect(design.settings).toEqual(recordedDesign(name).settings);
  const outlines = traceAll(design, storedStrands).map((group) => outlineStrips(design, group));
  expectRecordedOutlines(name, outlines);
});
