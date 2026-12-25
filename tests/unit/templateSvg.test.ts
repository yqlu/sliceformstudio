import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { DEFAULT_SETTINGS } from '../../src/core/model/design.ts';
import { snapSettings } from '../../src/core/model/settings.ts';
import { cutTemplate } from '../../src/core/trace/cutTemplate.ts';
import { fromMm } from '../../src/core/trace/paper.ts';
import type { CutLine, StripLengths } from '../../src/core/trace/strip.ts';
import { templateSvg } from '../../src/core/trace/templateSvg.ts';
import { readTemplate } from '../support/readTemplate.ts';
import { corpusText, DESIGNS, type RecordedCutLine, recordedDesign } from '../support/recordings.ts';
import { openStored } from '../support/trace.ts';

/** px. The file has 3 decimals. */
const ROUNDING = 0.0006;

const KINDS = { creases: 'crease', slits: 'slit', outlines: 'outline' } as const;

/** All lines of a file, as recordings have them. */
const linesIn = (svg: string): readonly RecordedCutLine[] =>
  readTemplate(svg).groups.flatMap(({ id, paths }) =>
    paths
      .flat()
      .map(
        ({ from, to }) => [defined(KINDS[id as keyof typeof KINDS], id), from.x, from.y, to.x, to.y] as const,
      ),
  );

const recordedLine = ({ kind, from, to }: CutLine): RecordedCutLine => [kind, from.x, from.y, to.x, to.y];

/** In whatever order. */
function expectSameLines(actual: readonly RecordedCutLine[], wanted: readonly RecordedCutLine[]): void {
  // By kind, height and then from left to right. Two lines of a strip are never nearer than the rounding.
  const inOrder = (lines: readonly RecordedCutLine[]) =>
    lines.toSorted(
      ([a, ax1, ay1, ax2, ay2], [b, bx1, by1, bx2, by2]) =>
        a.localeCompare(b) ||
        difference(ay1, by1) ||
        difference(ay2, by2) ||
        difference(ax1, bx1) ||
        difference(ax2, bx2),
    );
  const others = inOrder(wanted);
  expect(actual).toHaveLength(others.length);
  const different = inOrder(actual).filter((line, i) => {
    const other = defined(others[i], 'line');
    return line.some((value, k) =>
      typeof value === 'number' ? difference(value, Number(other[k])) !== 0 : value !== other[k],
    );
  });
  expect(different).toEqual([]);
}
/** 0 if it is only the rounding. */
const difference = (a: number, b: number): number => (Math.abs(a - b) < 2 * ROUNDING ? 0 : a - b);

// traceCutTemplate.test.ts shows that cutTemplate gives the recorded lines, and exactTrace.test.ts that designs have the
// recorded strips.
describe.each(DESIGNS)('the file for %s', (name) => {
  const { traced } = recordedDesign(name);
  const { settings } = openStored(corpusText(name)).design;
  const strips = traced.groups.flat().map((strip) => strip.lengths);
  const svg = templateSvg(strips, settings);

  test('has the lines of the template, which are the recorded ones', () => {
    // A space of 0 is another test. None of these designs has it.
    expect(settings.interSpacing).toBeGreaterThan(0);
    expectSameLines(linesIn(svg), cutTemplate(strips, settings).map(recordedLine));
    expectSameLines(linesIn(svg), traced.cutTemplate);
  });

  test('has one path for each strip', () => {
    const [creases, slits, outlines] = readTemplate(svg).groups.map(({ paths }) => paths.length);
    expect(outlines).toBe(strips.length);
    expect(creases).toBe(strips.filter((strip) => strip.length > 1).length);
    expect(slits).toBe(strips.filter((strip) => strip.some((segment) => segment.length > 1)).length);
  });
});

const TWO: readonly StripLengths[] = [[[40, 60], [100]], [[30, 30, 90]]];

test('groups are in the order in which they should be cut, with plain attributes', () => {
  const { groups } = readTemplate(templateSvg(TWO, DEFAULT_SETTINGS));
  expect(groups.map(({ id, title }) => [id, title])).toEqual([
    ['creases', 'Creases, only scored'],
    ['slits', 'Slits'],
    ['outlines', 'Outlines'],
  ]);
  groups.forEach(({ attributes }, i) => {
    const color = defined(['#ff0000', '#000000', '#0000ff'][i], 'color');
    expect(attributes).toContain(`fill="none" stroke="${color}" stroke-width="0.1"`);
  });
});

test.each([
  ['the default', DEFAULT_SETTINGS.printWidth, DEFAULT_SETTINGS.printHeight, 812.8, 457.2],
  ['A4', fromMm(297), fromMm(210), 297, 210],
  ['Letter', fromMm(279.4), fromMm(215.9), 279.4, 215.9],
])('the sheet has its size in mm: %s', async (_, printWidth, printHeight, width, height) => {
  const svg = templateSvg(TWO, snapSettings({ ...DEFAULT_SETTINGS, printWidth, printHeight }));
  const read = readTemplate(svg);
  expect([read.width, read.height]).toEqual([width, height]);
  expect(read.viewBox).toEqual([0, 0, expect.closeTo(printWidth, 2), expect.closeTo(printHeight, 2)]);
  // Another program sees the same size. It counts 72 px to an inch.
  const { format, width: px, height: py } = await sharp(Buffer.from(svg)).metadata();
  expect(format).toBe('svg');
  expect(Math.abs((px / 72) * 25.4 - width)).toBeLessThan(0.5);
  expect(Math.abs((py / 72) * 25.4 - height)).toBeLessThan(0.5);
});

test('another program draws each line in its color', async () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    widthFactor: 1,
    stripHeight: 40,
    printWidth: 300,
    printHeight: 150,
  };
  // Lines of 0.1 px are hard to see.
  const svg = templateSvg(TWO, settings).replaceAll('stroke-width="0.1"', 'stroke-width="3"');
  const picture = sharp(Buffer.from(svg)).flatten({ background: '#ffffff' });
  const { data, info } = await picture.raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => {
    const [column, row] = [Math.floor((x * info.width) / 300), Math.floor((y * info.height) / 150)];
    const start = (row * info.width + column) * info.channels;
    return [...data.subarray(start, start + 3)].map((value) => Math.round(value / 255)).join('');
  };
  // The first strip goes from 5 to 45 px, with a slit at 45, a crease at 105 and its end at 205.
  expect(at(45, 35)).toBe('000');
  expect(at(45, 15)).toBe('111');
  expect(at(105, 15)).toBe('100');
  expect(at(105, 35)).toBe('100');
  expect(at(205, 25)).toBe('001');
  expect(at(60, 5)).toBe('001');
  expect(at(230, 25)).toBe('111');
});

describe('without space between the strips', () => {
  const settings = { ...DEFAULT_SETTINGS, widthFactor: 1, stripHeight: 10, interSpacing: 0 };
  const edges = (...lengths: number[]) =>
    linesIn(
      templateSvg(
        lengths.map((length) => [[length]]),
        settings,
      ),
    )
      .filter(([, , y1, , y2]) => y1 === y2)
      .map(([, , y, x]) => ({ y, x }))
      .sort((a, b) => a.y - b.y);

  test('the line that two of them share is there once, as long as the longer one', () => {
    expect(edges(100, 60, 80)).toEqual([
      { y: 5, x: 105 },
      { y: 15, x: 105 },
      { y: 25, x: 85 },
      { y: 35, x: 85 },
    ]);
    expect(edges(50, 50)).toEqual([
      { y: 5, x: 55 },
      { y: 15, x: 55 },
      { y: 25, x: 55 },
    ]);
  });

  test('everything else is still there', () => {
    const all = cutTemplate(TWO, settings).length;
    expect(linesIn(templateSvg(TWO, settings))).toHaveLength(all - 1);
    const spaced = { ...settings, interSpacing: 0.1 };
    expect(linesIn(templateSvg(TWO, spaced))).toHaveLength(all);
  });
});

test('without strips, it is an empty sheet', async () => {
  const svg = templateSvg([], DEFAULT_SETTINGS);
  expect(readTemplate(svg).groups.map(({ paths }) => paths)).toEqual([[], [], []]);
  expect((await sharp(Buffer.from(svg)).metadata()).width).toBe(2304);
});
