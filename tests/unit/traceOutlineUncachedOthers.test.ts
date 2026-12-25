import { test } from 'vitest';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { corpusText, DESIGNS } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';
import { expectRecordedOutlines } from '../support/traceOutlines.ts';

test.each(DESIGNS.filter((name) => !name.startsWith('gallery/')))(
  '%s looks the same without the cache',
  (name) => {
    const { design, storedStrands } = openStored(corpusText(name));
    const outlines = traceAll(design, storedStrands).map((group) => outlineStrips(design, group));
    expectRecordedOutlines(name, outlines, 0.1);
  },
);
