import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/core/model/design.ts';
import {
  cutTemplate,
  layOutStrips,
  slitsAtEnds,
  slitsThrough,
  stripsOffSheet,
} from '../../src/core/trace/cutTemplate.ts';
import { fromMm } from '../../src/core/trace/paper.ts';
import type { StripLengths } from '../../src/core/trace/strip.ts';
import { parseStripInput } from '../../src/core/trace/stripInput.ts';
import {
  corpusText,
  DESIGNS,
  type RecordedCutLine,
  recordedDesign,
  recordedScenario,
} from '../support/recordings.ts';
import { expectCutTemplate, openStored, traceAll } from '../support/trace.ts';

test.each(DESIGNS)('%s has the recorded cutting template', (name) => {
  const { traced } = recordedDesign(name);
  const { settings } = openStored(corpusText(name)).design;
  const strips = traced.groups.flat().map((strip) => strip.lengths);
  expectCutTemplate(cutTemplate(strips, settings), traced.cutTemplate);
});

interface JsonStrips {
  readonly templates: readonly {
    readonly name: string;
    readonly json: string;
    readonly parameters: Pick<
      typeof DEFAULT_SETTINGS,
      'stripHeight' | 'widthFactor' | 'interSpacing' | 'printWidth' | 'printHeight'
    >;
    readonly lines: readonly RecordedCutLine[];
  }[];
  readonly validateStripFormat: readonly { readonly json: string; readonly valid: boolean }[];
  readonly rejected: readonly { readonly json: string; readonly alert: string | null }[];
}

describe('typed strips', () => {
  const recorded = recordedScenario<JsonStrips>('json-strips');

  test.each(recorded.templates)('$name', ({ json, parameters, lines }) => {
    const strips = parseStripInput(json);
    if (!strips.ok) throw new Error(`Refused: ${strips.error.kind}`);
    expectCutTemplate(cutTemplate(strips.value, { ...DEFAULT_SETTINGS, ...parameters }), lines);
  });

  test.each(recorded.validateStripFormat)('$json is a list of strips: $valid', ({ json, valid }) => {
    const parsed = parseStripInput(json);
    expect(parsed.ok).toBe(valid);
    if (parsed.ok) expect(parsed.value).toEqual(JSON.parse(json));
    else expect(parsed.error).toEqual({ kind: 'notStrips' });
  });

  test.each(recorded.rejected)('$json is refused', ({ json, alert }) => {
    // The legacy app has no message for text that isn't JSON.
    expect(parseStripInput(json)).toEqual({
      ok: false,
      error: { kind: alert === null ? 'notJson' : 'notStrips' },
    });
  });
});

test('says which strips are off the sheet, and on which side', () => {
  const settings = { ...DEFAULT_SETTINGS, widthFactor: 2, printWidth: 105, printHeight: 100 };
  const fits: StripLengths = [[20], [30]];
  const tooLong: StripLengths = [[20, 30.1]];
  const off = (...strips: StripLengths[]) => stripsOffSheet(layOutStrips(strips, settings), settings);
  expect(off(fits, tooLong, fits)).toEqual({ tooLong: [1], tooLow: [] });
  // The fourth strip would end at 5 + 3 * 30 + 15 = 110 px.
  expect(off(fits, tooLong, fits, fits)).toEqual({ tooLong: [1], tooLow: [3] });
  expect(off(fits, fits, fits, tooLong)).toEqual({ tooLong: [3], tooLow: [3] });
  expect(off()).toEqual({ tooLong: [], tooLow: [] });
});

test('the longest strips of Strata run off the sheet', () => {
  const { settings } = openStored(corpusText('gallery/strata')).design;
  const strips = recordedDesign('gallery/strata')
    .traced.groups.flat()
    .map((strip) => strip.lengths);
  const { tooLong, tooLow } = stripsOffSheet(layOutStrips(strips, settings), settings);
  expect(tooLong.length).toBeGreaterThan(0);
  // 5 px of margin, and then a strip each 30 px on a sheet of 1620 px.
  expect(tooLow).toEqual(strips.map((_, i) => i).slice(54));
});

describe('two slits from opposite sides at one place', () => {
  // In mm on the sheet, with a slit after each length and a crease between segments.
  const slitsIn = (...strip: StripLengths) => {
    const sizes = { ...DEFAULT_SETTINGS, widthFactor: 2 };
    const lengths = strip.map((segment) => segment.map((length) => fromMm(length) / 2));
    const [placed] = layOutStrips([lengths], sizes);
    return placed ? slitsThrough(placed).map(({ from }) => (from.x - placed.left) / fromMm(1)) : [];
  };

  test.each<[string, StripLengths, readonly number[]]>([
    ['the same place', [[10, 0, 10]], [10, 10]],
    ['a tenth of a mm between them', [[10, 0.1, 10, 10]], [10, 10.1]],
    [
      'a crease between them',
      [
        [10, 0.2],
        [0.2, 10],
      ],
      [10, 10.4],
    ],
    ['three of them', [[10, 0.2, 0.2, 10]], [10, 10.2, 10.4]],
    ['enough paper between them', [[10, 0.51, 10]], []],
    [
      'a crease right beside a slit',
      [
        [10, 0],
        [0.1, 10],
      ],
      [10, 10.1],
    ],
    [
      'creases and an end close to a slit',
      [
        [10, 0],
        [10, 0.1],
      ],
      [],
    ],
  ])('%s', (_, strip, wanted) => {
    expect(slitsIn(...strip)).toEqual(wanted.map((at) => expect.closeTo(at, 6)));
  });

  const cutThrough = (text: string) => {
    const { design, storedStrands } = openStored(text);
    const strips = traceAll(design, storedStrands).flatMap((group) => group.strips);
    return layOutStrips(
      strips.map(({ lengths }) => lengths),
      design.settings,
    ).map((strip) => slitsThrough(strip).length);
  };

  test('are in each of three strips that cross at one point', () => {
    const { designs } = recordedScenario<{
      readonly designs: readonly { readonly name: string; readonly input: string }[];
    }>('over-under');
    const three = designs.find(({ name }) => name === 'threeThroughOnePoint');
    expect(cutThrough(three?.input ?? '')).toEqual([2, 2, 2]);
  });

  test.each(DESIGNS)('are not in %s', (name) => {
    expect(cutThrough(corpusText(name)).filter((slits) => slits > 0)).toEqual([]);
  });
});

test('without an extension, the last slits are at the very ends of the strips', () => {
  const atEnds = (extension: number) => {
    const { design, storedStrands } = openStored(corpusText('starter/4612'));
    const settings = { ...design.settings, extension };
    const strips = traceAll({ ...design, settings }, storedStrands).flatMap((group) => group.strips);
    const placed = layOutStrips(
      strips.map(({ lengths }) => lengths),
      settings,
    );
    return placed.map((strip, i) => ({ slits: slitsAtEnds(strip).length, strip: strips[i] }));
  };
  expect(atEnds(0.3).filter(({ slits }) => slits > 0)).toEqual([]);
  const without = atEnds(0);
  expect(without.some(({ slits }) => slits === 2)).toBe(true);
  for (const { slits, strip } of without) {
    expect(slits).toBe(Number(strip?.extended.start) + Number(strip?.extended.end));
  }
});
