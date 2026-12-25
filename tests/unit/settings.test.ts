import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { DEFAULT_SETTINGS, EMPTY_DESIGN, type StripSettings } from '../../src/core/model/design.ts';
import { type SETTING_RANGES, snapSettings } from '../../src/core/model/settings.ts';
import { mustRun } from '../support/commands.ts';
import { idSource, openText } from '../support/compare.ts';
import { type RecordedSettings, recordedScenario } from '../support/recordings.ts';

interface Step {
  readonly do: {
    readonly kind: string;
    readonly file?: string;
    readonly setting?: keyof typeof SETTING_RANGES;
    readonly text?: string;
  };
  readonly after: { readonly settings?: RecordedSettings; readonly file?: string };
}
const sessions =
  recordedScenario<
    Readonly<
      Record<'roundTrip' | 'savedZeros' | 'typedValues' | 'unusualFiles', { readonly steps: readonly Step[] }>
    >
  >('paint-settings');

/** px of the cut strip per edge unit, which is how the extension is typed. */
const typedExtension = (px: number, { widthFactor }: StripSettings) => px / 50 / widthFactor;

test.each(['roundTrip', 'savedZeros', 'typedValues'] as const)('typed values: %s', (session) => {
  const newId = idSource();
  let design = EMPTY_DESIGN;
  let typed = 0;
  for (const { do: action, after } of sessions[session].steps) {
    const { kind, setting, text } = action;
    if (kind === 'toggleOutline') {
      const outline = !design.settings.outline;
      design = mustRun(design, { kind: 'setSettings', settings: { outline } }, newId);
    }
    if (kind === 'typeSetting') {
      const number = Number.parseFloat(defined(text, 'typed text'));
      const name = defined(setting, 'setting');
      const value = name === 'extension' ? typedExtension(number, design.settings) : number;
      design = mustRun(design, { kind: 'setSettings', settings: { [name]: value } }, newId);
      typed++;
    }
    // From here on, the session is about what the legacy app makes of a saved 0. See below.
    if (kind === 'save') break;
    expect(design.settings, `${kind} ${setting ?? ''} ${text ?? ''}`).toEqual(after.settings);
  }
  expect(typed).toBe({ roundTrip: 7, savedZeros: 5, typedValues: 24 }[session]);
});

describe('settings in a file', () => {
  const saved = (session: keyof typeof sessions) =>
    defined(sessions[session].steps.find(({ do: { kind } }) => kind === 'save')?.after.file, 'saved file');

  test('come back as they were saved', () => {
    const reopened = sessions.roundTrip.steps.find(({ do: { kind } }) => kind === 'reopenSavedFile');
    expect(openText(saved('roundTrip')).design.settings).toEqual(reopened?.after.settings);
  });

  test('can be 0, which the legacy app skips', () => {
    const { settings } = openText(saved('savedZeros')).design;
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      thickness: 0,
      extension: 0,
      interSpacing: 0,
      printWidth: 0,
      printHeight: 0,
    });
    const reopened = sessions.savedZeros.steps.find(({ do: { kind } }) => kind === 'reopenSavedFile');
    expect(reopened?.after.settings).toEqual(DEFAULT_SETTINGS);
  });

  test('are rounded and kept within the range of their slider', () => {
    const [outOfRange, some, none] = sessions.unusualFiles.steps.filter(({ do: action }) => action.file);
    const open = (step: Step | undefined) => openText(defined(step?.do.file, 'file')).design.settings;
    expect(open(outOfRange)).toEqual(outOfRange?.after.settings);
    // What a file doesn't say stays as it was in the legacy app. Here it gets the default.
    expect(open(some)).toEqual({ ...DEFAULT_SETTINGS, thickness: 6.3, stripHeight: 30 });
    expect(some?.after.settings).toMatchObject({ thickness: 6.3, stripHeight: 30 });
    expect(open(none)).toEqual(DEFAULT_SETTINGS);
  });
});

test('the defaults are within their ranges', () => {
  expect(snapSettings(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
});
