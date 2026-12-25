import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { DEFAULT_SETTINGS } from '../../src/core/model/design.ts';
import { cutTemplate, stripsOffSheet } from '../../src/core/trace/cutTemplate.ts';
import type { StripLengths } from '../../src/core/trace/strip.ts';
import { parseStripInput } from '../../src/core/trace/stripInput.ts';
import {
  corpusText,
  DESIGNS,
  type RecordedCutLine,
  recordedDesign,
  recordedScenario,
} from '../support/recordings.ts';
import { expectCutTemplate, openStored } from '../support/trace.ts';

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

test('says which strips are off the sheet', () => {
  const settings = { ...DEFAULT_SETTINGS, widthFactor: 2, printWidth: 105, printHeight: 100 };
  const [fits, tooLong]: readonly StripLengths[] = [[[20], [30]], [[20, 30.1]]];
  const strips = [defined(fits, 'strip'), defined(tooLong, 'strip'), defined(fits, 'strip')];
  expect(stripsOffSheet(strips, settings)).toEqual([1]);
  // The fourth strip would end at 5 + 3 * 30 + 15 = 110 px.
  expect(stripsOffSheet([...strips, defined(fits, 'strip')], settings)).toEqual([1, 3]);
});

test('the longest strip of Strata runs off the sheet', () => {
  const { settings } = openStored(corpusText('gallery/strata')).design;
  const strips = recordedDesign('gallery/strata')
    .traced.groups.flat()
    .map((strip) => strip.lengths);
  expect(stripsOffSheet(strips, settings)).not.toEqual([]);
});
