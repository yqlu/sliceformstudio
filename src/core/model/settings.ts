import { DEFAULT_SETTINGS, type StripSettings } from './design.ts';
import { type ParameterRange, snapToRange } from './parameterRange.ts';

type NumericSetting = Exclude<keyof StripSettings, 'outline'>;

/** px. The end of the slider for the strip width in the legacy app. */
export const LEGACY_WIDEST = 15;
/** Twice as much for now, to try out what very wide strips do. */
const WIDEST = 30;

/** The sliders for strips and cutting templates, in the units of StripSettings. */
export const SETTING_RANGES: Readonly<Record<NumericSetting, ParameterRange>> = {
  thickness: { initial: DEFAULT_SETTINGS.thickness, min: 0, max: WIDEST, step: 0.1 },
  extension: { initial: DEFAULT_SETTINGS.extension, min: 0, max: 0.8, step: 0.01 },
  stripHeight: { initial: DEFAULT_SETTINGS.stripHeight, min: 10, max: 50, step: 1 },
  widthFactor: { initial: DEFAULT_SETTINGS.widthFactor, min: 0.1, max: 5, step: 0.1 },
  interSpacing: { initial: DEFAULT_SETTINGS.interSpacing, min: 0, max: 50, step: 1 },
  printWidth: { initial: DEFAULT_SETTINGS.printWidth, min: 0, max: 3000, step: 10 },
  printHeight: { initial: DEFAULT_SETTINGS.printHeight, min: 0, max: 3000, step: 10 },
};

/**
 * What designs keep, finer than any slider. Sizes of paper are shown in mm and stored in px: 0.001 px are 0.0003 mm, so
 * that a size with a decimal or two is the same number again when it is read.
 */
const STORED_STEP = 0.001;

/** Within the ranges, and otherwise as they are up to a few decimals. Rounding to steps is up to the sliders. */
export const snapSettings = (settings: StripSettings): StripSettings =>
  changeNumbers(settings, (range, value) => snapToRange({ ...range, step: STORED_STEP }, value));

/** What the sliders of the legacy app make of the values in its files. */
export const snapToSliders = (settings: StripSettings): StripSettings => {
  const snapped = changeNumbers(settings, snapToRange);
  return { ...snapped, thickness: Math.min(snapped.thickness, LEGACY_WIDEST) };
};

function changeNumbers(
  settings: StripSettings,
  change: (range: ParameterRange, value: number) => number,
): StripSettings {
  const changed = (name: NumericSetting) => change(SETTING_RANGES[name], settings[name]);
  return {
    thickness: changed('thickness'),
    extension: changed('extension'),
    outline: settings.outline,
    stripHeight: changed('stripHeight'),
    widthFactor: changed('widthFactor'),
    interSpacing: changed('interSpacing'),
    printWidth: changed('printWidth'),
    printHeight: changed('printHeight'),
  };
}
