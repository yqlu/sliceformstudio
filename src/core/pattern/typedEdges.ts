import { edgeIndex, err, ok, type Result } from '../brand.ts';
import type { CustomTemplate, EdgePair } from '../model/tile.ts';

type Edges = CustomTemplate['edges'];

/** What someone typed to say which edges a template connects by rule. */
export interface TypedRule {
  readonly interval: string;
  readonly start: string;
  readonly span: string;
}

export type TypedRuleError =
  | { readonly kind: 'notANumber'; readonly field: keyof TypedRule }
  | { readonly kind: 'intervalNotPositive' | 'spanIsZero' };

/** Only reads the whole number at the start of each field, so "2.9" is 2. */
export function typedRule(typed: TypedRule): Result<Edges, TypedRuleError> {
  const read = (field: keyof TypedRule) => Number.parseInt(typed[field], 10);
  const rule = {
    kind: 'every',
    interval: read('interval'),
    start: read('start'),
    span: read('span'),
  } as const;
  for (const field of ['interval', 'start', 'span'] as const) {
    if (Number.isNaN(rule[field])) return err({ kind: 'notANumber', field });
  }
  if (rule.interval <= 0) return err({ kind: 'intervalNotPositive' });
  if (rule.span === 0) return err({ kind: 'spanIsZero' });
  return ok(rule);
}

/** `index` is the place of the bad pair in the list, from 0. */
export type TypedPairsError =
  | { readonly kind: 'notJson' | 'notAList' | 'empty' }
  | { readonly kind: 'notAPair' | 'notWholeNumbers'; readonly index: number };

/**
 * A typed list of edge pairs, for example "[[0,1],[3,2,true]]". The third value of a pair flips it. Edge
 * numbers wrap around, below 0 as well, where the legacy app fails.
 */
export function typedPairs(text: string, sides: number): Result<Edges, TypedPairsError> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return err({ kind: 'notJson' });
  }
  if (!Array.isArray(json)) return err({ kind: 'notAList' });
  if (json.length === 0) return err({ kind: 'empty' });
  const pairs: EdgePair[] = [];
  for (const [index, pair] of json.entries()) {
    if (!Array.isArray(pair) || pair.length < 2 || pair.length > 3) return err({ kind: 'notAPair', index });
    const [start, end, flipped]: readonly unknown[] = pair;
    if (!isWhole(start) || !isWhole(end)) return err({ kind: 'notWholeNumbers', index });
    pairs.push({ start: edgeIndex(start, sides), end: edgeIndex(end, sides), flipped: Boolean(flipped) });
  }
  return ok({ kind: 'manual', pairs });
}

const isWhole = (value: unknown): value is number => Number.isInteger(value);
