import { describe, expect, test } from 'vitest';
import { stripTotals } from '../../src/core/trace/stripTotals.ts';
import { expectNear, LENGTH_TOLERANCE } from '../support/compare.ts';
import { corpusText, DESIGNS, recordedDesign } from '../support/recordings.ts';
import { expectRecordedStrips, openStored, traceAll } from '../support/trace.ts';

describe.each(DESIGNS)('%s', (name) => {
  const { design, storedStrands } = openStored(corpusText(name));
  const recorded = recordedDesign(name).traced;

  test('has the recorded strips', () => {
    expectRecordedStrips(design, storedStrands, recorded.groups);
  });

  test('has the recorded longest strip and shortest segment', () => {
    const strips = traceAll(design, storedStrands).flatMap((group) => group.strips);
    const totals = stripTotals(strips);
    if (strips.length === 0) {
      // old/irregular_v02 has no strands at all.
      expect(totals).toEqual({ longestStrip: 0, shortestSegment: Number.POSITIVE_INFINITY });
      return;
    }
    expectNear(totals.longestStrip, recorded.longestStrip, LENGTH_TOLERANCE, 'longest strip');
    expectNear(totals.shortestSegment, recorded.shortestSegment, LENGTH_TOLERANCE, 'shortest segment');
  });
});
