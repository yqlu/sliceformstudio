import { err, ok, type Result } from '../brand.ts';
import { parseJson } from '../json.ts';
import type { StripLengths } from './strip.ts';

export type StripInputError =
  | { readonly kind: 'notJson' }
  /** Not a list of strips, each a list of segments, each a list of numbers, all of them with something in it. */
  | { readonly kind: 'notStrips' };

/**
 * Reads the lengths that people type to make a cutting template without a design. Like the legacy app, this
 * accepts zero and negative lengths, and numbers too large for JavaScript, which become Infinity.
 */
export function parseStripInput(text: string): Result<readonly StripLengths[], StripInputError> {
  const json = parseJson(text);
  if (!json.ok) return json;
  return isListOf(json.value, isStrip) ? ok(json.value) : err({ kind: 'notStrips' });
}

function isListOf<T>(value: unknown, isItem: (item: unknown) => item is T): value is readonly T[] {
  return Array.isArray(value) && value.length > 0 && value.every(isItem);
}
const isNumber = (value: unknown): value is number => typeof value === 'number';
const isSegment = (value: unknown): value is readonly number[] => isListOf(value, isNumber);
const isStrip = (value: unknown): value is StripLengths => isListOf(value, isSegment);
