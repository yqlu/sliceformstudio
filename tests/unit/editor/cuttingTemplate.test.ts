import { describe, expect, test } from 'vitest';
import { defined, hexColor } from '../../../src/core/brand.ts';
import { DEFAULT_SETTINGS } from '../../../src/core/model/design.ts';
import { snapSettings } from '../../../src/core/model/settings.ts';
import { layOutStrips } from '../../../src/core/trace/cutTemplate.ts';
import { fromMm } from '../../../src/core/trace/paper.ts';
import type { StripLengths } from '../../../src/core/trace/strip.ts';
import { fileNameFrom } from '../../../src/editor/files/fileName.ts';
import {
  ADVICE_FOR_DESIGN,
  ADVICE_FOR_TYPED,
  fittingMessage,
  problemMessage,
  problemsOf,
} from '../../../src/editor/strips/template/problems.ts';
import { rulerTicks } from '../../../src/editor/strips/template/rulerTicks.ts';
import { COMMON_SHEETS, commonSheet, lyingLike } from '../../../src/editor/strips/template/sheets.ts';
import { rangeInMm, shownMm } from '../../../src/editor/strips/template/sizes.ts';
import { templateName } from '../../../src/editor/strips/template/templateName.ts';
import { pieceName } from '../../../src/editor/strips/texts.ts';

test.each([
  [false, false, 'Finished piece'],
  [true, false, 'Largest piece'],
  [false, true, 'Laid flat'],
  [true, true, 'Largest piece, laid flat'],
])('one of several: %s, linked: %s, so its size is that of the %s', (isOneOfSeveral, isLinked, name) => {
  expect(pieceName({ isOneOfSeveral, isLinked })).toBe(name);
});

test.each([
  ['#F44336', 'festival_red'],
  ['#673AB7', 'festival_deep_purple'],
  ['#64b5f6', 'festival_blue_300'],
  ['#12ab9f', 'festival_12AB9F'],
  [null, 'festival_not_painted'],
])('the file for strips in %s is called %s', (color, name) => {
  expect(templateName('festival', color === null ? null : hexColor(color))).toBe(name);
});

test.each([
  ['Latin', 'a'.repeat(250)],
  ['Cyrillic', 'ж'.repeat(100)],
  ['Japanese', '星'.repeat(66)],
])('the color is still in the name of the file if the design has a very long %s one', (_, design) => {
  for (const [color, ending] of [
    ['#F44336', '_red'],
    ['#673AB7', '_deep_purple'],
  ] as const) {
    const name = templateName(design, hexColor(color));
    expect(name.endsWith(ending)).toBe(true);
    expect(design).toContain(name.slice(0, -ending.length));
    expect(name.length).toBeGreaterThan(60);
    // Nothing is cut off anymore when it is saved.
    expect(fileNameFrom(name)).toBe(name);
  }
});

describe('the ruler', () => {
  const numbers = (zero: number, pxPerMm: number, length = 700) =>
    rulerTicks({ zero, pxPerMm, length })
      .filter(({ size }) => size === 'number')
      .map(({ mm }) => mm);

  test.each([
    [0.05, 1000],
    [0.1, 500],
    [0.7, 100],
    [1, 50],
    [4.9, 20],
    [5, 10],
    [50, 1],
    [70, 1],
  ])('with %d px to a mm has a number every %d mm', (pxPerMm, distance) => {
    expect(numbers(0, pxPerMm).slice(0, 2)).toEqual([0, distance]);
  });

  test('has numbers that are far enough apart at every zoom, and ten ticks from one to the next', () => {
    for (let pxPerMm = 0.02; pxPerMm < 100; pxPerMm *= 1.17) {
      const ticks = rulerTicks({ zero: 0, pxPerMm, length: 700 });
      const [first, second] = ticks.filter(({ size }) => size === 'number');
      const distance = defined(second, 'number').at - defined(first, 'number').at;
      expect(distance).toBeGreaterThanOrEqual(50 - 1e-9);
      expect(distance).toBeLessThan(126);
      expect(ticks.indexOf(defined(second, 'number'))).toBe(10);
      expect(ticks[5]?.size).toBe('half');
    }
  });

  test('begins at the sheet, wherever that is', () => {
    expect(rulerTicks({ zero: 40, pxPerMm: 1, length: 700 })[0]).toEqual({ mm: 0, at: 40, size: 'number' });
    const [first, ...others] = rulerTicks({ zero: -123, pxPerMm: 1, length: 200 });
    expect(first).toEqual({ mm: 125, at: 2, size: 'half' });
    expect(others.at(-1)).toEqual({ mm: 320, at: 197, size: 'small' });
    expect(numbers(-123, 1, 200)).toEqual([150, 200, 250, 300]);
  });

  test('is empty if the sheet is out of view or nothing has a size yet', () => {
    expect(rulerTicks({ zero: 800, pxPerMm: 1, length: 700 })).toEqual([]);
    expect(rulerTicks({ zero: 0, pxPerMm: 0, length: 0 })).toEqual([]);
  });
});

describe('sheets', () => {
  test.each(COMMON_SHEETS)('$name is recognized after it was stored, also turned', (sheet) => {
    const stored = ({ width, height }: { readonly width: number; readonly height: number }) => {
      const { printWidth, printHeight } = snapSettings({
        ...DEFAULT_SETTINGS,
        printWidth: fromMm(width),
        printHeight: fromMm(height),
      });
      return { width: shownMm(printWidth), height: shownMm(printHeight) };
    };
    expect(commonSheet(stored(sheet))).toBe(sheet);
    expect(commonSheet(stored({ width: sheet.height, height: sheet.width }))).toBe(sheet);
  });

  test('the default is that of a laser cutter, and others are none of them', () => {
    const { printWidth, printHeight } = DEFAULT_SETTINGS;
    const size = { width: shownMm(printWidth), height: shownMm(printHeight) };
    expect(commonSheet(size)?.name).toBe('Laser cutter, 32 × 18 in');
    expect(commonSheet({ width: 297, height: 211 })).toBeUndefined();
  });

  test('another one lies as the one before', () => {
    const wide = { width: 420, height: 297 };
    expect(lyingLike({ width: 300, height: 200 }, wide)).toEqual(wide);
    expect(lyingLike({ width: 200, height: 300 }, wide)).toEqual({ width: 297, height: 420 });
    expect(lyingLike({ width: 300, height: 300 }, wide)).toEqual(wide);
  });
});

test.each(['stripHeight', 'interSpacing', 'printWidth', 'printHeight'] as const)(
  'every step from one end of %s to the other is the same number afterwards',
  (setting) => {
    const { min, max, step } = rangeInMm(setting);
    for (let i = 0; i <= Math.round((max - min) / step); i++) {
      const mm = Number((min + i * step).toFixed(1));
      expect(shownMm(snapSettings({ ...DEFAULT_SETTINGS, [setting]: fromMm(mm) })[setting])).toBe(mm);
    }
  },
);

describe('problems', () => {
  // 100 px high, so that three strips of 15 px and their space fit.
  const settings = { ...DEFAULT_SETTINGS, widthFactor: 1, printWidth: 300, printHeight: 100 };
  const short: StripLengths = [[20, 100]];
  const long: StripLengths = [[200, 154.33]];
  const said = (strips: readonly StripLengths[], changed = settings, advice = ADVICE_FOR_DESIGN) =>
    problemsOf(layOutStrips(strips, changed), changed).map((problem) =>
      problemMessage(problem, strips.length, advice),
    );

  test('there are none if everything fits', () => {
    expect(said([short, short, short])).toEqual([]);
    expect(said([])).toEqual([]);
    expect([0, 1, 3].map(fittingMessage)).toEqual([
      'There are no strips to cut, so the sheet is empty.',
      'The strip fits on the sheet.',
      'All 3 strips fit on the sheet.',
    ]);
  });

  test('strips that are too long', () => {
    expect(said([short, long])).toEqual([
      '1 of 2 strips is too long for the sheet: 100 mm. Make the scale smaller or the sheet wider.',
    ]);
    expect(said([long, short, long])).toEqual([
      '2 of 3 strips are too long for the sheet, the longest 100 mm. Make the scale smaller or the sheet wider.',
    ]);
  });

  test('strips that don’t fit below the others', () => {
    const help = 'Make the sheet taller or the space smaller, or paint some strips in another color.';
    expect(said([short, short, short, short])).toEqual([
      `1 of 4 strips doesn’t fit below the others. ${help}`,
    ]);
    expect(said([long, short, short, short, long])).toEqual([
      '2 of 5 strips are too long for the sheet, the longest 100 mm. Make the scale smaller or the sheet wider.',
      `2 of 5 strips don’t fit below the others. ${help}`,
    ]);
  });

  test('nothing fits', () => {
    const help = 'Make the scale smaller or the sheet larger.';
    expect(said([long])).toEqual([`The strip doesn’t fit on the sheet. It is 100 mm long. ${help}`]);
    expect(said([long, long, long, short])).toEqual([
      `None of the 4 strips fits on the sheet. The longest is 100 mm long. ${help}`,
    ]);
    expect(said([short, short], { ...settings, printHeight: 10 })).toHaveLength(1);
  });

  test('strips that are cut in two', () => {
    const crossed: StripLengths = [[20, 0, 30]];
    const what = 'would fall apart, because two of';
    const help =
      'That happens where three strips cross at one point. Move one of them a little in the motif.';
    expect(said([crossed])).toEqual([`The strip ${what} its slits are at the same place. ${help}`]);
    expect(said([crossed, short])).toEqual([
      `1 of 2 strips ${what} its slits are at the same place. ${help}`,
    ]);
    expect(said([crossed, crossed, short])).toEqual([
      `2 of 3 strips ${what} their slits are at the same place. ${help}`,
    ]);
    // It is what matters most.
    expect(said([crossed, long])).toEqual([
      expect.stringContaining('fall apart'),
      expect.stringContaining('too long'),
    ]);
  });

  test('strips that are only cut in two because the scale is small', () => {
    const near: StripLengths = [[20, 5, 30]];
    expect(said([near], { ...settings, widthFactor: 0.3 })).toEqual([
      'The strip would fall apart, because two of its slits are less than 0.5 mm apart. Make the scale larger, or move one of the strips that cross there a little in the motif.',
    ]);
    expect(said([near], { ...settings, widthFactor: 0.4 })).toEqual([]);
    // No scale is large enough for all of them.
    expect(said([near, [[20, 0.3, 30]]], { ...settings, widthFactor: 0.3 })).toEqual([
      expect.stringContaining('three strips cross at one point'),
    ]);
  });

  test('what helps typed strips has nothing to do with a design', () => {
    const typed = (strip: StripLengths, changed = {}) =>
      said([strip, strip, strip, strip], { ...settings, printHeight: 40, ...changed }, ADVICE_FOR_TYPED);
    const all = [...typed([[20, 5, 30]], { widthFactor: 0.3 }), ...typed([[20, 0, 30]]), ...typed([[0, 20]])];
    // Each one also has too many strips.
    expect(all).toHaveLength(6);
    for (const message of all) {
      expect(message).toMatch(/\.$/);
      expect(message).not.toMatch(/motif|color|extension/);
    }
  });

  test('slits at the very end of the paper', () => {
    expect(said([[[0, 20, 30]]])).toEqual([
      'The extension is 0, so the last slits are at the very ends of the strips. Close this and make the extension larger.',
    ]);
    expect(said([[[20], [30, 0]]])).toHaveLength(1);
    // A slit on a crease is no such end.
    expect(said([[[20, 0], [30]]])).toEqual([]);
  });
});
