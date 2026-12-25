import { edgeIndex, err, ok, type Result } from '../brand.ts';
import type { CustomTemplate, EdgePair } from '../model/tile.ts';

type Edges = CustomTemplate['edges'];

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
