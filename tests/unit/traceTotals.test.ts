import { expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { cutTemplate } from '../../src/core/trace/cutTemplate.ts';
import { finishedSize } from '../../src/core/trace/finishedSize.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { stripTotals } from '../../src/core/trace/stripTotals.ts';
import { corpusText, type RecordedCutLine, recordedScenario, type XY } from '../support/recordings.ts';
import { expectCutTemplate, openStored, traceAll } from '../support/trace.ts';

interface Downloading {
  readonly downloading: {
    readonly steps: readonly {
      readonly do: { readonly kind: string; readonly at?: number };
      readonly after?: {
        readonly settings?: { readonly extension: number };
        readonly colors?: readonly { readonly strips: readonly XY[] }[];
        readonly lines?: readonly RecordedCutLine[];
        readonly labels?: { readonly widthFactor: { readonly tooltip: readonly string[] } };
      };
    }[];
  };
}

test('the sizes and lines that the download dialog shows for one color', () => {
  const { steps } = recordedScenario<Downloading>('strip-settings').downloading;
  const { design, storedStrands } = openStored(corpusText('starter/4612'));
  const { widthFactor } = design.settings;
  const traceWith = (extension: number) => {
    const changed = { ...design, settings: { ...design.settings, extension } };
    const [group] = traceAll(changed, storedStrands);
    const { strips } = defined(group, 'group');
    return { strips, outlines: outlineStrips(changed, defined(group, 'group')) };
  };
  const px = (text: string | undefined) => Number(/([\d.]+) px/.exec(text ?? '')?.[1]);

  let traced = traceWith(design.settings.extension);
  // The app doesn't update these two when the extension changes later.
  const { longestStrip, shortestSegment } = stripTotals(traced.strips);
  let colors: readonly { readonly strips: readonly XY[] }[] = [];
  for (const { do: action, after } of steps) {
    if (after?.colors) colors = after.colors;
    if (after?.settings) traced = traceWith(after.settings.extension);
    if (!after?.lines || !after.labels) continue;
    const strips = defined(colors[action.at ?? 0], 'color').strips.map(
      ([, s]) => defined(traced.strips[s], 'strip').lengths,
    );
    expectCutTemplate(cutTemplate(strips, design.settings), after.lines);
    const [width, longest, shortest] = after.labels.widthFactor.tooltip;
    expect(longestStrip * widthFactor).toBeCloseTo(px(longest), 1);
    expect(shortestSegment * widthFactor).toBeCloseTo(px(shortest), 1);
    // The legacy app measures along the axes of the group, and this tiling fits into a smaller box if it is turned.
    const size = defined(finishedSize([traced.outlines]), 'size');
    expect(size.length * widthFactor).toBeLessThan(px(width));
    expect(size.length * widthFactor).toBeGreaterThan(0.9 * px(width));
  }
});

test('totals of nothing', () => {
  expect(stripTotals([])).toEqual({ longestStrip: 0, shortestSegment: Number.POSITIVE_INFINITY });
});

test('a slit right on a crease is no short segment', () => {
  const lengths = [
    [20, 0],
    [30, 7],
    [0.0008, 12],
  ];
  expect(stripTotals([{ lengths }]).shortestSegment).toBe(7);
});
