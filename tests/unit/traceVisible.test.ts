// At a crossing, the strip that goes over is drawn and the other one isn't.
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { distance, samePlace } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import type { StripOutline, TracedGroup } from '../../src/core/trace/strip.ts';
import { passagesOf } from '../support/passages.ts';
import { randomDesign } from '../support/randomDesign.ts';
import { corpusText, DESIGNS } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';

const isDrawn = (outline: StripOutline, at: Point<'group'>): boolean =>
  outline.filter((polygon) => contains(polygon, at)).length % 2 === 1;

/** Looks at crossings that are not close to others. `both` and `gap` say where it isn't so. */
function look(design: Design, traced: TracedGroup) {
  const outlines = outlineStrips(design, traced);
  const passages = passagesOf(design, traced);
  const found: { right: string[]; both: string[]; gap: string[] } = { right: [], both: [], gap: [] };
  for (const one of passages.filter(({ over, under }) => over && !under)) {
    const near = passages.filter(
      (other) => other !== one && distance(other.at, one.at) < 4 * design.settings.thickness,
    );
    const [other] = near;
    if (!other || near.length > 1 || !samePlace(one.at, other.at) || other.over) continue;
    const over = isDrawn(defined(outlines[one.strip], 'outline'), one.at);
    const under = one.strip !== other.strip && isDrawn(defined(outlines[other.strip], 'outline'), one.at);
    const place = `${one.strip} over ${other.strip} at ${one.at.x.toFixed(1)}, ${one.at.y.toFixed(1)}`;
    (under ? found.both : over ? found.right : found.gap).push(place);
  }
  return found;
}

test.each(DESIGNS)('%s', (name) => {
  const { design, storedStrands } = openStored(corpusText(name));
  const found = traceAll(design, storedStrands).map((group) => look(design, group));
  expect(found.flatMap(({ both }) => both)).toEqual([]);
  // Legacy quirk: two strips that cross twice in a row, close to each other. Where one of them goes under the
  // second time, its end is cut out of the other one, up to the middle.
  expect(found.flatMap(({ gap }) => gap)).toHaveLength(name === 'starter/18filler' ? 30 : 0);
});

test('random designs', async () => {
  let total = 0;
  await fc.assert(
    fc.property(randomDesign, ({ design, strands }) => {
      for (const traced of traceAll(design, strands)) {
        const { right, both } = look(design, traced);
        expect(both).toEqual([]);
        total += right.length;
      }
    }),
    { numRuns: 500, seed: 1 },
  );
  expect(total).toBeGreaterThan(100);
});
