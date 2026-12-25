import type { StripSettings } from '../../../core/model/design.ts';
import type { ParameterRange } from '../../../core/model/parameterRange.ts';

/** Someone left a field with a number that it can't have, so it has the nearest one now. */
export interface Correction {
  readonly message: string;
  /** With the number that it has now. Once there are others, the message is out of date. */
  readonly settings: StripSettings;
}
export type OnCorrected = (message: string) => void;

/** Everything about a field of the template but its value. */
export const templateField = (
  label: string,
  unit: string,
  range: ParameterRange,
  onCorrected: OnCorrected,
) => ({
  label,
  unit,
  range,
  onCorrected: (now: number) =>
    onCorrected(
      `${label} can be ${range.min} to ${range.max}\u00a0${unit}, so it is ${now}\u00a0${unit} now.`,
    ),
});
