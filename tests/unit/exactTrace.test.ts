// The designs as the app opens them, with exact positions and the strands that their motifs make, against the
// recordings. trace.test.ts shows that the strips of the file as it is, which are the link between the two here, are
// exactly the recorded ones.
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { isCropped } from '../../src/core/crop/crop.ts';
import { apply, compose, invert } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { recolorStrips } from '../../src/core/trace/recolor.ts';
import type { Strip, TracedGroup } from '../../src/core/trace/strip.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { expectLengths, LENGTH_TOLERANCE, openExact } from '../support/compare.ts';
import { corpusText, DESIGNS, recordedDesign, recordedOutlines } from '../support/recordings.ts';
import { writtenLike } from '../support/sameStrips.ts';
import { generatedStrands, NOW_FILLED, openStored, traceAll } from '../support/trace.ts';
import { expectOutlines, REDRAWN } from '../support/traceOutlines.ts';

interface Tolerances {
  /** px */
  readonly lengths: number;
  readonly outlines: number;
}

/** A side of a tile that was typed with 3 or 4 decimals is a little longer or shorter now. */
const CORRECTED: Readonly<Record<string, Tolerances>> = {
  'starter/57': { lengths: 0.005, outlines: 0.1 },
  'gallery/medallion': { lengths: 0.1, outlines: 0.2 },
};

function tolerancesFor(name: string, design: Design): Tolerances {
  // A crop line cuts strands, and the corners that it goes through move by up to 0.003 px.
  const lengths = isCropped(design) ? 0.01 : LENGTH_TOLERANCE;
  return CORRECTED[name] ?? { lengths, outlines: 0.1 };
}

/** px. Medallion needs nearly all of it. */
const STRAND_TOLERANCE = 0.08;

test('a file whose inferred tiles were empty in the legacy app has other strips now that they are filled', () => {
  expect(NOW_FILLED).toHaveLength(1);
  for (const name of NOW_FILLED) {
    expect(recordedDesign(name).traced.groups.map((strips) => strips.length)).toEqual([66]);
    expect(traceDesign(openExact(name)).map(({ strips }) => strips.length)).toEqual([31]);
  }
});

describe.each(DESIGNS.filter((name) => !NOW_FILLED.includes(name)))('%s', (name) => {
  const recorded = recordedDesign(name).traced;
  const saved = openStored(corpusText(name));
  const design = openExact(name);
  const strands = generatedStrands(design);
  const traced = traceAll(design, strands);
  const tolerances = tolerancesFor(name, design);
  /** With strips in the recorded order and direction. */
  const groups = traceAll(saved.design, saved.storedStrands).map((group, g) =>
    writtenLike(
      { design: saved.design, strands: saved.storedStrands, group },
      { design, strands, group: defined(traced[g], 'group') },
      STRAND_TOLERANCE,
    ),
  );

  test('has the recorded strips', () => {
    expect(groups.map(({ strips }) => strips.length)).toEqual(recorded.groups.map((strips) => strips.length));
    recorded.groups.forEach((strips, g) => {
      strips.forEach((wanted, s) => {
        const strip = defined(groups[g]?.strips[s], 'strip');
        const where = `group ${g} strip ${s}`;
        expect(strip.closed, where).toBe(wanted.closed);
        expect(strip.extended, where).toEqual({ start: wanted.extendedStart, end: wanted.extendedEnd });
        expectLengths(strip.lengths, wanted.lengths, tolerances.lengths, where);
      });
    });
  });

  test('has the recorded outlines', () => {
    const outlines = groups.map((group, g) => {
      // Only the place on the canvas is the same. An exact group has its own origin.
      const [before, now] = [saved.design.groups[g], design.groups[g]];
      const move = compose(invert(defined(before, 'group').toCanvas), defined(now, 'group').toCanvas);
      return outlineStrips(design, group).map((outline) =>
        outline.map((polygon) => polygon.map((point) => apply(move, point))),
      );
    });
    expectOutlines(outlines, recordedOutlines(name), tolerances.outlines, REDRAWN[name]);
  });

  test('has every color on the recorded strips', () => {
    const colors = recolorStrips(design.colors, traced).map(({ color, strips }) => ({
      color: color.color,
      strips: strips.map(({ group, strip }) => {
        const at = traced.findIndex((other) => other.group === group);
        return nameOf(defined(traced[at], 'group'), defined(traced[at]?.strips[strip], 'strip'));
      }),
    }));
    expect(colors).toEqual(
      recorded.colors.map(({ hex, strips }) => ({
        color: hex,
        strips: strips.map(([g, s]) =>
          nameOf(defined(groups[g], 'group'), defined(groups[g]?.strips[s], 'strip')),
        ),
      })),
    );
  });
});

const nameOf = ({ group }: TracedGroup, { path }: Strip): string =>
  `${group}: ${path
    .map(({ strand: { tile, strand } }) => `${tile}/${strand}`)
    .sort()
    .join(' ')}`;
