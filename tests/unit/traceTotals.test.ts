import { expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { cutTemplate } from '../../src/core/trace/cutTemplate.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { stripTotals, totalWidth } from '../../src/core/trace/stripTotals.ts';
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
  const widths: { readonly shown: number; readonly mine: number }[] = [];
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
    widths.push({ shown: px(width), mine: totalWidth([traced.outlines]) * widthFactor });
  }
  const [before, after] = widths;
  // With the short extensions, the box that the browser puts around turned tiles is larger than the strips.
  expect(before?.mine).toBeLessThan(before?.shown ?? 0);
  expect(after?.mine).toBeCloseTo(after?.shown ?? 0, 1);
});

test('totals of nothing', () => {
  expect(stripTotals([])).toEqual({ longestStrip: 0, shortestSegment: Number.POSITIVE_INFINITY });
  expect(totalWidth([])).toBe(0);
  expect(totalWidth([[]])).toBe(0);
});

test('a slit right on a crease is no short segment', () => {
  const lengths = [
    [20, 0],
    [30, 7],
    [0.0008, 12],
  ];
  expect(stripTotals([{ lengths }]).shortestSegment).toBe(7);
});

test('the widest group counts', () => {
  const square = (size: number) => [
    [
      { x: 0, y: 0 },
      { x: size, y: 0 },
      { x: size, y: size / 2 },
      { x: 0, y: size / 2 },
    ],
  ];
  expect(totalWidth([[square(10)], [square(30), square(20)]])).toBe(30);
});
