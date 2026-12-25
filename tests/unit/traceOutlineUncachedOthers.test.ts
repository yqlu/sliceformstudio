import { expect, test } from 'vitest';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { corpusText, DESIGNS, recordedOutlines } from '../support/recordings.ts';
import { openStored, traceAll, worstOutline } from '../support/trace.ts';

test.each(DESIGNS.filter((name) => !name.startsWith('gallery/')))(
  '%s looks the same without the cache',
  (name) => {
    const { design, storedStrands } = openStored(corpusText(name));
    const outlines = traceAll(design, storedStrands).map((group) => outlineStrips(design, group));
    const { distance, at } = worstOutline(outlines, recordedOutlines(name));
    expect(distance, at).toBeLessThan(0.1);
  },
);
