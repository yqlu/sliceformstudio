import { roundTo } from '../../../core/geometry/numeric.ts';
import type { ParameterRange } from '../../../core/model/parameterRange.ts';
import { SETTING_RANGES } from '../../../core/model/settings.ts';
import { toMm } from '../../../core/trace/paper.ts';

/** Paper isn't cut more exactly than this, in mm. */
const STEP = 0.1;

/** What people read of a size in px of the sheet. */
export const shownMm = (px: number): number => roundTo(toMm(px), 1);

type PaperSetting = 'stripHeight' | 'interSpacing' | 'printWidth' | 'printHeight';

/**
 * The range of a setting in mm. Its ends can be a little outside of the range in px, which brings them back in, so that they
 * are still the same number afterwards.
 */
export function rangeInMm(setting: PaperSetting): ParameterRange {
  const { initial, min, max } = SETTING_RANGES[setting];
  return { initial: shownMm(initial), min: shownMm(min), max: shownMm(max), step: STEP };
}
