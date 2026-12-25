import { type ParameterRange, snapToRange } from '../pattern/parameters.ts';
import { DEFAULT_SETTINGS, type StripSettings } from './design.ts';

type NumericSetting = Exclude<keyof StripSettings, 'outline'>;

/** The sliders for strips and cutting templates, in the units of StripSettings. */
export const SETTING_RANGES: Readonly<Record<NumericSetting, ParameterRange>> = {
  thickness: { initial: DEFAULT_SETTINGS.thickness, min: 0, max: 15, step: 0.1 },
  extension: { initial: DEFAULT_SETTINGS.extension, min: 0, max: 0.8, step: 0.01 },
  stripHeight: { initial: DEFAULT_SETTINGS.stripHeight, min: 10, max: 50, step: 1 },
  widthFactor: { initial: DEFAULT_SETTINGS.widthFactor, min: 0.1, max: 5, step: 0.1 },
  interSpacing: { initial: DEFAULT_SETTINGS.interSpacing, min: 0, max: 50, step: 1 },
  printWidth: { initial: DEFAULT_SETTINGS.printWidth, min: 0, max: 3000, step: 10 },
  printHeight: { initial: DEFAULT_SETTINGS.printHeight, min: 0, max: 3000, step: 10 },
};

/** Rounded and kept within the ranges, as the sliders do with typed values and with those in a file. */
export function snapSettings(settings: StripSettings): StripSettings {
  const snapped = (name: NumericSetting) => snapToRange(SETTING_RANGES[name], settings[name]);
  return {
    thickness: snapped('thickness'),
    extension: snapped('extension'),
    outline: settings.outline,
    stripHeight: snapped('stripHeight'),
    widthFactor: snapped('widthFactor'),
    interSpacing: snapped('interSpacing'),
    printWidth: snapped('printWidth'),
    printHeight: snapped('printHeight'),
  };
}
