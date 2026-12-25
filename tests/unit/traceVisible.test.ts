// At a crossing, the strip that goes over is drawn and the other one isn't.
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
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

/** px. For a place on the edge of what is drawn, rounding decides on which side it is, also that of positions in old files. */
const ON_EDGE = 0.05;
const isOnEdge = (outline: StripOutline, at: Point<'group'>): boolean =>
  outline.some((polygon) =>
    polygon.some((corner, i) => {
      const next = defined(polygon[(i + 1) % polygon.length], 'corner');
      return distanceToSegment(at, [corner, next]) < ON_EDGE;
    }),
  );

/** Looks at crossings that are not close to others. All but `right` say where it isn't so. */
function look(design: Design, traced: TracedGroup) {
  const outlines = outlineStrips(design, traced);
  const passages = passagesOf(design, traced);
  const found: Record<'right' | 'both' | 'gap' | 'atEnd', string[]> = {
    right: [],
    both: [],
    gap: [],
    atEnd: [],
  };
  for (const one of passages.filter(({ over, under }) => over && !under)) {
    const near = passages.filter(
      (other) => other !== one && distance(other.at, one.at) < 4 * design.settings.thickness,
    );
    const [other] = near;
    if (!other || near.length > 1 || !samePlace(one.at, other.at) || other.over) continue;
    const upper = defined(outlines[one.strip], 'outline');
    const over = isDrawn(upper, one.at);
    const under = one.strip !== other.strip && isDrawn(defined(outlines[other.strip], 'outline'), one.at);
    const place = `${one.strip} over ${other.strip} at ${one.at.x.toFixed(1)}, ${one.at.y.toFixed(1)}`;
    const lower = defined(outlines[other.strip], 'outline');
    const isAtEnd = isOnEdge(upper, one.at) || isOnEdge(lower, one.at);
    (isAtEnd ? found.atEnd : under ? found.both : over ? found.right : found.gap).push(place);
  }
  return found;
}

/** How often a strip ends right at the middle of a crossing. */
const ENDS: Readonly<Record<string, number>> = {
  // Legacy quirk: two strips that cross twice in a row, close to each other. Where one of them goes under the second time,
  // its end is cut out of the other one, up to the middle.
  'starter/18filler': 36,
  // Strips jump to another tile there.
  'gallery/rampart': 2,
  'gallery/rampart_colored': 1,
};

test.each(DESIGNS)('%s', (name) => {
  const { design, storedStrands } = openStored(corpusText(name));
  const found = traceAll(design, storedStrands).map((group) => look(design, group));
  expect(found.flatMap(({ both }) => both)).toEqual([]);
  expect(found.flatMap(({ gap }) => gap)).toEqual([]);
  expect(found.flatMap(({ atEnd }) => atEnd)).toHaveLength(ENDS[name] ?? 0);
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
