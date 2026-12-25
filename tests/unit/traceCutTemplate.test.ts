import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/core/model/design.ts';
import { cutTemplate, layOutStrips, slitsAtEnds, stripsOffSheet } from '../../src/core/trace/cutTemplate.ts';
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
