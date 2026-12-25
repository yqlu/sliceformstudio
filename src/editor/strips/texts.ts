import type { HexColor } from '../../core/brand.ts';
import type { PaintPlace } from '../../core/trace/paint.ts';
import { colorName } from '../tracing/swatches.ts';

export function stripCount(count: number, none = 'no strips'): string {
  if (count === 0) return none;
  return count === 1 ? '1 strip' : `${count} strips`;
}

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
