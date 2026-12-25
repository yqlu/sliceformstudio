import { parseList, type TypedNumber } from '../../../core/exact/expression.ts';
import { EDGE_UNIT, toRadians } from '../../../core/geometry/numeric.ts';
import type { Polygon } from '../../../core/geometry/polygon.ts';
import { walkPolygon } from '../../../core/model/shape.ts';
import { isBlank, type TypedTile } from '../../../core/typed/newTileDef.ts';

/** A number in a list, and how it was understood. */
export interface ReadEntry {
  readonly text: string;
  readonly value: number;
}

interface ReadList {
  readonly entries: readonly ReadEntry[];
  /** The part after them that makes no sense, or not yet. It can be empty. null if there is none. */
  readonly unclear: string | null;
}

/** Reads a list up to its first mistake. */
export function readSoFar(typed: string): ReadList {
  const text = typed.replace(/^\s*\[/, '').replace(/\]\s*$/, '');
  const asEntry = ({ from, to, value }: TypedNumber): ReadEntry => ({ text: text.slice(from, to), value });
  const all = parseList(text);
  if (all.ok) return { entries: all.value.map(asEntry), unclear: null };
  // There are no commas inside of a number.
  const { at } = all.error;
  const start = at === 0 ? 0 : text.lastIndexOf(',', at - 1) + 1;
  const end = text.indexOf(',', at);
  const before = parseList(text.slice(0, start));
  return {
    entries: before.ok ? before.value.map(asEntry) : [],
    unclear: text.slice(start, end < 0 ? undefined : end).trim(),
  };
}

/**
 * The outline as far as it is clear, from the start of the first side to the end of the last one, in px. Nothing says yet
 * where it goes after the last angle. null if there is nothing to draw.
 */
export function outlineSoFar(typed: TypedTile): Polygon<'tile'> | null {
  const lengths = readSoFar(typed.lengths).entries.map(({ value }) => value);
  const angles = readSoFar(typed.angles).entries.map(({ value }) => value);
  if (!lengths.every((length) => length > 0 && length < 1e6)) return null;
  const sides = isBlank(typed.angles)
    ? lengths
    : isBlank(typed.lengths)
      ? [...angles, 0].map(() => 1)
      : lengths.slice(0, angles.length + 1);
  if (sides.length === 0 || (sides.length === 1 && isBlank(typed.lengths))) return null;
  // Without angles, all are equal.
  const count = Math.max(3, sides.length);
  const equal = (180 * (count - 2)) / count;
  const corners = sides.map((_, vertex) => (isBlank(typed.angles) ? equal : (angles[vertex - 1] ?? 180)));
  return walkPolygon(sides, corners.map(toRadians)).map(({ x, y }) => ({
    x: x * EDGE_UNIT,
    y: y * EDGE_UNIT,
  }));
}

/** People in many countries write 1,618. If that seems to be in a list, this is what they mean: "1.618". */
export function decimalWithComma(typed: string): string | null {
  // As a side of its own, the second number would be very long.
  const [, whole, decimals] = /(?<![\d.])(\d),(\d{2,})(?![\d.])/.exec(typed) ?? [];
  return whole !== undefined && decimals !== undefined && Number(decimals) > 20
    ? `${whole}.${decimals}`
    : null;
}
