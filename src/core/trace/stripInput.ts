import { err, ok, type Result } from '../brand.ts';
import type { StripLengths } from './strip.ts';

/** Both count from 1. A strip or a part that hasn't begun yet is the next one. */
export interface PlaceInStrips {
  readonly strip: number;
  /** null if it is about the strip and not about one of its parts. */
  readonly part: number | null;
}

export type StripInputError =
  /** Not a single strip. */
  | { readonly kind: 'blank' }
  /** Something that isn't a list. `found` is what is there instead. */
  | { readonly kind: 'noList'; readonly found: string }
  /** Not all brackets are closed. */
  | { readonly kind: 'endsEarly' }
  | { readonly kind: 'afterEnd'; readonly found: string }
  | { readonly kind: 'unexpected'; readonly at: PlaceInStrips; readonly found: string }
  | {
      readonly kind:
        | 'commaMissing'
        | 'nothingAfterComma'
        /** A strip or a part without any lengths. */
        | 'empty'
        /** A length where a strip or a part should be. */
        | 'notInBrackets'
        | 'negative'
        | 'tooLarge';
      readonly at: PlaceInStrips;
    };

/** Nobody has paper this long, whether it is in mm or in px. Larger numbers can't be drawn. */
const LONGEST = 100_000;

/** A number, a word or a single sign. */
const TOKENS = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[\p{L}\p{N}]+|\S/giu;

/**
 * Reads the lengths that people type to make a cutting template without a design: JSON as in the legacy app, a list of strips,
 * each a list of parts between creases, each a list of lengths between slits. A length can be 0, as between a slit and a crease
 * at the same place. The legacy app also took lengths below 0 and infinite ones, which nobody can cut.
 */
export function parseStripInput(text: string): Result<readonly StripLengths[], StripInputError> {
  const strips: number[][][] = [];
  /** How many brackets are open. */
  let depth = 0;
  /** What has to come next is a strip, a part or a length, and not a comma or a closing bracket. */
  let isItemDue = true;
  let last = '';
  for (const [token] of text.matchAll(TOKENS)) {
    const number = Number(token);
    const isItem = token === '[' || !Number.isNaN(number);
    if (depth === 0) {
      if (strips.length > 0) return err({ kind: 'afterEnd', found: token });
      if (last !== '') return err({ kind: 'blank' });
      if (token !== '[') return err({ kind: 'noList', found: token });
    }
    const strip = strips.at(-1);
    const at: PlaceInStrips =
      depth < 2
        ? { strip: strips.length + 1, part: null }
        : { strip: strips.length, part: (strip?.length ?? 0) + (depth === 2 ? 1 : 0) };
    if (isItem && !isItemDue) return err({ kind: 'commaMissing', at });
    if (token === '[' && depth < 3) {
      depth++;
      if (depth === 2) strips.push([]);
      if (depth === 3) strip?.push([]);
    } else if (token === ']') {
      if (last === ',') return err({ kind: 'nothingAfterComma', at });
      if (last === '[' && depth > 1)
        return err({ kind: 'empty', at: depth === 2 ? { ...at, part: null } : at });
      depth--;
      isItemDue = false;
    } else if (token === ',' && !isItemDue) {
      isItemDue = true;
    } else if (Number.isNaN(number)) {
      return err({ kind: 'unexpected', at, found: token });
    } else if (depth < 3) {
      return err({ kind: 'notInBrackets', at });
    } else {
      if (number < 0) return err({ kind: 'negative', at });
      if (number > LONGEST) return err({ kind: 'tooLarge', at });
      strip?.at(-1)?.push(number);
      isItemDue = false;
    }
    last = token;
  }
  if (depth > 0) return err({ kind: 'endsEarly' });
  return strips.length > 0 ? ok(strips) : err({ kind: 'blank' });
}
