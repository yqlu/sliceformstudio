import type { HexColor } from '../../core/brand.ts';
import type { FinishedPiece } from '../../core/trace/finishedSize.ts';
import type { PaintPlace } from '../../core/trace/paint.ts';
import { colorName } from '../tracing/swatches.ts';

export function stripCount(count: number, none = 'no strips'): string {
  if (count === 0) return none;
  return count === 1 ? '1 strip' : `${count} strips`;
}

/** What the numbers next to it are the size of. */
export function pieceName({
  isOneOfSeveral,
  isLinked,
}: Pick<FinishedPiece, 'isOneOfSeveral' | 'isLinked'>): string {
  if (isOneOfSeveral) return isLinked ? 'Largest piece, laid flat' : 'Largest piece';
  return isLinked ? 'Laid flat' : 'Finished piece';
}

/** What the button and its dialog are called. In 3D, there is no room on the button for all of it. */
export const EXPORT = {
  strips: { button: 'Export image', title: 'Export image' },
  paper: { button: 'Export', title: 'Export image or model' },
};

export const stripName = (number: number): string => `Strip ${number}`;

/** `total` counts the strips of that color, with the one that is or would be there. */
export const placeName = ({ color, at }: PaintPlace, total: number): string =>
  color === null || at === undefined ? colorName(color) : `${colorName(color)}, place ${at + 1} of ${total}`;

/** For screen readers, once a strip was picked up with the keyboard. */
export const LIFTED_HELP =
  'The arrow keys move it to another place or color. The space bar puts it down, and Escape leaves it where it was.';
export const movedMessage = (strip: string, place: string): string => `${strip} is in ${place} now.`;
export const notMovedMessage = (strip: string): string => `${strip} is where it was.`;

export const unpaintedMessage = (strip: string): string => `${strip} has no color now.`;
export const mergedMessage = (from: HexColor, to: HexColor): string =>
  `${colorName(from)} is part of ${colorName(to)} now, because other strips have that color too.`;
