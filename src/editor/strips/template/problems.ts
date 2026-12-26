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

/** What helps against some problems. That depends on where the strips come from. */
export interface Advice {
  /** Two slits are nearly at the same place, and far enough apart on a larger scale. */
  readonly nearSlits: string;
  readonly sameSlits: string;
  readonly tooMany: string;
  readonly openSlits: string;
}

export const ADVICE_FOR_DESIGN: Advice = {
  nearSlits: 'Make the scale larger, or move one of the strips that cross there a little in the motif.',
  sameSlits: 'That happens where three strips cross at one point. Move one of them a little in the motif.',
  tooMany: 'Make the sheet taller or the space smaller, or paint some strips in another color.',
  openSlits:
    'The extension is 0, so the last slits are at the very ends of the strips. Close this and make the extension larger.',
};

export const ADVICE_FOR_TYPED: Advice = {
  nearSlits: 'Make the scale larger, or type a longer length between them.',
  sameSlits: 'Type a longer length between them.',
  tooMany: 'Make the sheet taller or the space smaller, or type fewer strips at a time.',
  openSlits:
    'A strip begins or ends with a length of 0, so it has a slit at the very end. Close this and type a longer length there.',
};

/** What is wrong and what helps. `all` is the number of strips. */
export function problemMessage(problem: TemplateProblem, all: number, advice: Advice): string {
  switch (problem.kind) {
    case 'cutThrough': {
      const { count, isByScale } = problem;
      const what = `${all === 1 ? 'The strip' : `${count} of ${all} strips`} would fall apart, because two of ${count === 1 ? 'its' : 'their'} slits are`;
      return isByScale
        ? `${what} less than ${LEAST_PAPER} mm apart. ${advice.nearSlits}`
        : `${what} at the same place. ${advice.sameSlits}`;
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
      return `${count} of ${all} strips ${what} below the others. ${advice.tooMany}`;
    }
    case 'openSlits':
      return advice.openSlits;
    default:
      return assertNever(problem);
  }
}
