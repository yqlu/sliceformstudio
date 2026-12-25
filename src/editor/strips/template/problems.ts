import { assertNever } from '../../../core/brand.ts';
import type { StripSettings } from '../../../core/model/design.ts';
import { SETTING_RANGES } from '../../../core/model/settings.ts';
import { LEAST_PAPER } from '../../../core/tolerances.ts';
import {
  type StripOnSheet,
  slitsAtEnds,
  slitsThrough,
  stripsOffSheet,
} from '../../../core/trace/cutTemplate.ts';
import { fromMm } from '../../../core/trace/paper.ts';
import { shownMm } from './sizes.ts';

/** Why a template is hard to use. Someone can still want it. `longest` is in px of the sheet. */
export type TemplateProblem =
  /** Two slits from opposite sides are at one place. `isByScale` if they are far enough apart on a larger scale. */
  | { readonly kind: 'cutThrough'; readonly count: number; readonly isByScale: boolean }
  | { readonly kind: 'nothingFits'; readonly longest: number }
  | { readonly kind: 'tooLong'; readonly count: number; readonly longest: number }
  /** There are more strips than have room below each other. */
  | { readonly kind: 'tooMany'; readonly count: number }
  /** The last slits are at the very ends of the strips. */
  | { readonly kind: 'openSlits' };

export function problemsOf(
  strips: readonly StripOnSheet[],
  settings: StripSettings,
): readonly TemplateProblem[] {
  const { tooLong, tooLow } = stripsOffSheet(strips, settings);
  const longest = Math.max(...strips.map(({ left, right }) => right - left));
  const problems: TemplateProblem[] = [];
  const cutThrough = strips.filter((strip) => slitsThrough(strip).length > 0);
  if (cutThrough.length > 0) {
    const leastAtFullScale = (fromMm(LEAST_PAPER) * settings.widthFactor) / SETTING_RANGES.widthFactor.max;
    const isByScale = cutThrough.every((strip) => slitsThrough(strip, leastAtFullScale).length === 0);
    problems.push({ kind: 'cutThrough', count: cutThrough.length, isByScale });
  }
  if (strips.length > 0 && new Set([...tooLong, ...tooLow]).size === strips.length) {
    problems.push({ kind: 'nothingFits', longest });
  } else {
    if (tooLong.length > 0) problems.push({ kind: 'tooLong', count: tooLong.length, longest });
    if (tooLow.length > 0) problems.push({ kind: 'tooMany', count: tooLow.length });
  }
  if (strips.some((strip) => slitsAtEnds(strip).length > 0)) problems.push({ kind: 'openSlits' });
  return problems;
}

/** What to say if there are no problems. */
export function fittingMessage(all: number): string {
  if (all === 0) return 'There are no strips to cut, so the sheet is empty.';
  return all === 1 ? 'The strip fits on the sheet.' : `All ${all} strips fit on the sheet.`;
}

/** What is wrong and what helps. `all` is the number of strips. */
export function problemMessage(problem: TemplateProblem, all: number): string {
  switch (problem.kind) {
    case 'cutThrough': {
      const { count, isByScale } = problem;
      const what = `${all === 1 ? 'The strip' : `${count} of ${all} strips`} would fall apart, because two of ${count === 1 ? 'its' : 'their'} slits are`;
      return isByScale
        ? `${what} less than ${LEAST_PAPER} mm apart. Make the scale larger, or move one of the strips that cross there a little in the motif.`
        : `${what} at the same place. That happens where three strips cross at one point. Move one of them a little in the motif.`;
    }
    case 'nothingFits': {
      const size = `${shownMm(problem.longest)} mm long`;
      const what =
        all === 1
          ? `The strip doesn’t fit on the sheet. It is ${size}.`
          : `None of the ${all} strips fits on the sheet. The longest is ${size}.`;
      return `${what} Make the scale smaller or the sheet larger.`;
    }
    case 'tooLong': {
      const { count } = problem;
      const what = count === 1 ? 'is too long for the sheet:' : 'are too long for the sheet, the longest';
      return `${count} of ${all} strips ${what} ${shownMm(problem.longest)} mm. Make the scale smaller or the sheet wider.`;
    }
    case 'tooMany': {
      const { count } = problem;
      const what = count === 1 ? 'doesn’t fit' : 'don’t fit';
      return `${count} of ${all} strips ${what} below the others. Make the sheet taller or the space smaller, or paint some strips in another color.`;
    }
    case 'openSlits':
      return 'The extension is 0, so the last slits are at the very ends of the strips. Close this and make the extension larger.';
    default:
      return assertNever(problem);
  }
}
