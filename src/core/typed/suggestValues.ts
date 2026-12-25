import { defined } from '../brand.ts';
import { parseList, type TypedNumber } from '../exact/expression.ts';
import { lengthValue, stepsOf } from '../exact/length.ts';
import { angleText, lengthText } from '../exact/notation.ts';
import { asAngle, asLength } from '../exact/number.ts';
import {
  commonSize,
  type ExactLength,
  type PiFraction,
  piFraction,
  type RingSize,
  ringSize,
} from '../exact/ring.ts';
import { headingsOf } from '../model/exactShape.ts';
import { sameData } from '../model/sameData.ts';
import type { TileDef } from '../model/tile.ts';
import type { Guess } from '../recognize/guess.ts';
import { findSides } from '../recognize/sides.ts';
import { isBlank, readOutline, type TypedTile } from './newTileDef.ts';
import { angleFor, asDecimal, differs, inDegrees, lengthFor, lengthsFor, NOISE } from './roundedNumbers.ts';

/** An exact value that a typed decimal seems to stand for. */
export interface Suggestion {
  readonly field: keyof TypedTile;
  /** The places in the list, from 0, of all entries that say this number. */
  readonly entries: readonly number[];
  /** What to type instead, such as phi or 360/7. */
  readonly text: string;
  /** Edge units or degrees. */
  readonly value: number;
}

export interface Suggestions {
  readonly suggestions: readonly Suggestion[];
  /** With all of them the outline closes exactly. As typed, it closes only roughly or not at all. */
  readonly closes: boolean;
}

/**
 * Finds decimals that are probably rounded, such as 1.62 or 51.43. A side can also be meant to fit onto one of the tiles
 * in the palette. Taking all suggestions never makes a tile worse: what is accepted still is, and what is exact stays
 * exact.
 */
export function suggestValues(typed: TypedTile, palette: readonly TileDef[] = []): Suggestions {
  const others = sidesIn(palette);
  const angles = suggestAngles(typed);
  const before = qualityOf(typed);
  const simple = [...angles.suggestions, ...suggestLengths(typed, angles.exact, others)];
  const after = qualityOf(applySuggestions(typed, simple));
  if (after.kind === 'exact') return { suggestions: simple, closes: before.kind !== 'exact' };

  const lengths = suggestClosing(typed, angles.exact, others);
  const closing = lengths && [...angles.suggestions, ...lengths];
  if (closing && qualityOf(applySuggestions(typed, closing)).kind === 'exact') {
    return { suggestions: closing, closes: before.kind !== 'exact' };
  }
  // Values that take a finished outline further from closing are not the ones that it was made with.
  const isWorse = before.kind === 'exact' || (before.kind === 'measured' && after.gap > before.gap + NOISE);
  return { suggestions: isWorse ? [] : simple, closes: false };
}

/** Each length once. */
function sidesIn(palette: readonly TileDef[]): readonly ExactLength[] {
  const lengths = palette.flatMap(({ shape }) => (shape.kind === 'exact' ? shape.lengths : []));
  return lengths.filter((length, i) => !lengths.slice(0, i).some((other) => sameData(length, other)));
}

/** The same lists with the suggested values in them. */
export function applySuggestions(typed: TypedTile, suggestions: readonly Suggestion[]): TypedTile {
  const replaced = (field: keyof TypedTile): string => {
    const texts = new Map(
      suggestions
        .filter((suggestion) => suggestion.field === field)
        .flatMap(({ entries, text }) => entries.map((entry) => [entry, text] as const)),
    );
    // From the end, so that the places of the entries before stay the same.
    return entriesOf(typed, field).reduceRight((all, { from, to }, i) => {
      const text = texts.get(i);
      return text === undefined ? all : all.slice(0, from) + text + all.slice(to);
    }, typed[field]);
  };
  return { lengths: replaced('lengths'), angles: replaced('angles') };
}

interface Quality {
  readonly kind: 'refused' | 'measured' | 'exact';
  /** How far the outline is from closing, in edge units. */
  readonly gap: number;
}

function qualityOf(typed: TypedTile): Quality {
  const outline = readOutline(typed);
  if (!outline.ok) return { kind: 'refused', gap: Number.POSITIVE_INFINITY };
  const { shape, gap } = outline.value;
  return shape.kind === 'measured' ? { kind: 'measured', gap } : { kind: 'exact', gap: 0 };
}

/** None if there is a mistake in the list. */
function entriesOf(typed: TypedTile, field: keyof TypedTile): readonly TypedNumber[] {
  const list = parseList(typed[field]);
  return list.ok ? list.value : [];
}

type Replacement = Pick<Suggestion, 'text' | 'value'>;

/** One suggestion for all entries that are the same. `replacements` has one for each entry, or null. */
function asSuggestions(
  typed: TypedTile,
  field: keyof TypedTile,
  replacements: readonly (Replacement | null)[],
): readonly Suggestion[] {
  const found = new Map<string, Replacement & { readonly entries: number[] }>();
  for (const [i, entry] of entriesOf(typed, field).entries()) {
    const replacement = replacements[i];
    if (!replacement) continue;
    const key = `${entry.value} ${replacement.text}`;
    const same = found.get(key) ?? { ...replacement, entries: [] };
    same.entries.push(i);
    found.set(key, same);
  }
  return [...found.values()].map(({ entries, text, value }) => ({ field, entries, text, value }));
}

const asReplacement = (length: ExactLength): Replacement => ({
  text: lengthText(length),
  value: lengthValue(length),
});

interface Angles {
  readonly suggestions: readonly Suggestion[];
  /** All angles, as suggested. null if they aren't those of a polygon. */
  readonly exact: readonly PiFraction[] | null;
}

function suggestAngles(typed: TypedTile): Angles {
  if (isBlank(typed.angles)) {
    const count = entriesOf(typed, 'lengths').length;
    const equal = Array.from({ length: count }, () => piFraction(count - 2, count));
    return { suggestions: [], exact: count < 3 ? null : equal };
  }
  const entries = entriesOf(typed, 'angles');
  const asTyped = entries.map(({ exact }) => exact && asAngle(exact));
  const better = entries.map((entry) => angleFor(entry, asDecimal(typed.angles, entry)));
  const suggestions = asSuggestions(
    typed,
    'angles',
    better.map((angle) => angle && { text: angleText(angle), value: inDegrees(angle) }),
  );
  const improved = asCorners(asTyped.map((angle, i) => better[i] ?? angle));
  if (improved) return { suggestions, exact: improved };
  const unchanged = asCorners(asTyped);
  return unchanged ? { suggestions: [], exact: unchanged } : { suggestions, exact: null };
}

const sizeFor = (angles: readonly PiFraction[]): RingSize | null =>
  commonSize(angles.map(({ den }) => ringSize(den, 1)));

/** null if a polygon can't have these angles. */
function asCorners(angles: readonly (PiFraction | null)[]): readonly PiFraction[] | null {
  const known = angles.flatMap((angle) => angle ?? []);
  const size = sizeFor(known);
  if (!size || known.length < angles.length || known.length < 3) return null;
  const sum = known.reduce((total, angle) => total + stepsOf(angle, size), 0);
  return sum === (known.length - 2) * size.order ? known : null;
}

/** What makes sense for each side by itself. */
function suggestLengths(
  typed: TypedTile,
  angles: readonly PiFraction[] | null,
  others: readonly ExactLength[],
): readonly Suggestion[] {
  const order = (angles && sizeFor(angles)?.order) ?? 1;
  const lengths = entriesOf(typed, 'lengths').map((entry) =>
    lengthFor(entry, asDecimal(typed.lengths, entry), { order, others }),
  );
  return asSuggestions(
    typed,
    'lengths',
    lengths.map((length) => length && asReplacement(length)),
  );
}

/** Less likely values are good enough for an outline that closes with them. */
const MAX_BY_CHANCE = 1;
/** Makes the doubt in a value comparable to that in a side which follows from the others, see findSides. */
const DOUBT = 0.1;
/** In a number that looks rounded. More than in the value that it seems to stand for. */
const DOUBT_IN_ROUNDED = 0.02;

/** The search takes 0.1 seconds for so many different lengths, and much longer for more. No real tile has them. */
const MAX_DIFFERENT = 12;

/** Lengths that close the outline together. null if there are none, or only with changes to what isn't a decimal. */
function suggestClosing(
  typed: TypedTile,
  angles: readonly PiFraction[] | null,
  others: readonly ExactLength[],
): readonly Suggestion[] | null {
  const size = angles && sizeFor(angles);
  const entries = entriesOf(typed, 'lengths');
  if (!size || entries.length !== angles.length) return null;
  if (new Set(entries.map(({ value }) => value)).size > MAX_DIFFERENT) return null;
  const context = { order: size.order, others };

  const entryWith = (length: number): TypedNumber =>
    defined(
      entries.find(({ value }) => value === length),
      'typed length',
    );
  const guesses = (length: number): readonly Guess<ExactLength>[] => {
    const entry = entryWith(length);
    const asTyped = entry.exact && asLength(entry.exact);
    const decimal = asDecimal(typed.lengths, entry);
    const doubtAsTyped = lengthFor(entry, decimal, context) ? DOUBT_IN_ROUNDED : 0;
    const possible = decimal ? lengthsFor(decimal, context) : [];
    return [
      ...(asTyped ? [{ value: asTyped, doubt: doubtAsTyped }] : []),
      ...possible
        .filter(({ byChance }) => byChance <= MAX_BY_CHANCE)
        .map(({ exact, byChance }) => ({ value: exact, doubt: byChance * DOUBT })),
    ];
  };
  // Angles are typed for the end of each side.
  const corners = angles.map((_, vertex) => defined(angles.at(vertex - 1), 'angle'));
  const lengths = entries.map(({ value }) => value);
  const isRounded = (length: number) => asDecimal(typed.lengths, entryWith(length)) !== null;
  const outline = { lengths, headings: headingsOf(corners, size), size, rest: null };
  const sides = findSides(outline, { guesses, canFollow: isRounded })?.choices[0];
  if (!sides) return null;
  const changed = sides.map((side, i) => (differs(lengthValue(side), lengths[i] ?? 0) ? side : null));
  if (entries.some((entry, i) => changed[i] && !asDecimal(typed.lengths, entry))) return null;
  return asSuggestions(
    typed,
    'lengths',
    changed.map((side) => side && asReplacement(side)),
  );
}
