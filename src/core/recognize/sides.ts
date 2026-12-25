import { defined } from '../brand.ts';
import { closingLengths } from '../exact/closing.ts';
import { ringOf } from '../exact/cyclotomicRing.ts';
import { lengthValue, lengthVector, sizeOfLength } from '../exact/length.ts';
import { commonSize, type ExactLength, type RingSize } from '../exact/ring.ts';
import { near } from '../geometry/numeric.ts';
import { type Guess, LENGTH_TOLERANCE, MAX_DOUBT, NO_DOUBT } from './guess.ts';

/** An outline as far as it is known: its angles are exact, its sides are measured. */
export interface Outline {
  /** In edge units. */
  readonly lengths: readonly number[];
  /** Where each side points, in steps of 180°/Q. */
  readonly headings: readonly number[];
  readonly size: RingSize;
}

/** Exact lengths for all sides, in order. */
export type Sides = readonly ExactLength[];

export interface PossibleSides {
  /**
   * The most likely first. They differ only in sides that cancel each other out however long they are, as in a rhombus
   * or a rectangle.
   */
  readonly choices: readonly Sides[];
  /**
   * The lengths of all other sides, without which the outline wouldn't close. Empty if there is some doubt about each of
   * them, because an outline also closes if it is larger or smaller.
   */
  readonly established: readonly ExactLength[];
}

/**
 * Finds exact lengths that close an outline. null if there are none close to the measured ones. Up to two sides can get
 * whatever length follows from the others. `canFollow` can rule that out for sides that are known.
 */
export function findSides(
  outline: Outline,
  guesses: (length: number) => readonly Guess<ExactLength>[],
  canFollow: (length: number) => boolean = () => true,
): PossibleSides | null {
  const groups = equalSides(outline.lengths);
  const isFree = (group: EqualSides) => cancelOut(group, outline);
  const closed = closeOutline(
    groups.filter((group) => !isFree(group)),
    outline,
    guesses,
    canFollow,
  );
  if (!closed) return null;
  let choices: readonly Choice[] = [closed];
  for (const group of groups.filter(isFree)) {
    const possible = guesses(group.length);
    choices = extend(choices, (choice) => withGuesses(choice, group, possible));
  }
  const inOrder = ({ lengths }: Choice) =>
    outline.lengths.map((_, side) => defined(lengths.get(side), 'length'));
  const established = closed.isCertain ? [...new Set(closed.lengths.values())] : [];
  return { choices: choices.map(inOrder), established };
}

interface EqualSides {
  readonly sides: readonly number[];
  /** Of the first one. */
  readonly length: number;
}

/** Edge units, which is 0.025 px. The last side of a typed tile takes up the errors of the others. */
const EQUAL = 5e-4;

function equalSides(lengths: readonly number[]): readonly EqualSides[] {
  const groups: { readonly sides: number[]; readonly length: number }[] = [];
  for (const [side, length] of lengths.entries()) {
    const group = groups.find((other) => near(other.length, length, EQUAL));
    if (group) group.sides.push(side);
    else groups.push({ sides: [side], length });
  }
  return groups;
}

function cancelOut({ sides }: EqualSides, { headings, size }: Outline): boolean {
  const ring = ringOf(size.order);
  const sum = sides.reduce(
    (total, side) => ring.add(total, ring.power(defined(headings[side], 'heading'))),
    ring.zero,
  );
  return ring.equals(sum, ring.zero);
}

/** Exact lengths for some of the sides. */
interface Choice {
  readonly lengths: ReadonlyMap<number, ExactLength>;
  /** Sides that follow from the others. */
  readonly missing: readonly number[];
  readonly doubt: number;
  /** There is no doubt about one of the lengths. */
  readonly isCertain: boolean;
}

const MAX_CHOICES = 100;

const extend = (choices: readonly Choice[], by: (choice: Choice) => readonly Choice[]): readonly Choice[] =>
  choices
    .flatMap(by)
    .sort((a, b) => a.doubt - b.doubt)
    .slice(0, MAX_CHOICES);

const withLength = (
  choice: Choice,
  sides: readonly number[],
  { value, doubt }: Guess<ExactLength>,
): Choice => ({
  ...choice,
  lengths: new Map([...choice.lengths, ...sides.map((side) => [side, value] as const)]),
  doubt: choice.doubt + doubt,
});

const withGuesses = (
  choice: Choice,
  { sides }: EqualSides,
  possible: readonly Guess<ExactLength>[],
): readonly Choice[] =>
  possible.map((guess) => ({
    ...withLength(choice, sides, guess),
    isCertain: choice.isCertain || guess.doubt < NO_DOUBT,
  }));

/**
 * The most likely lengths that close an outline. Those of one or two sides can follow from the others, but only if the
 * outline doesn't close with likely lengths for all sides, which is hardly ever a coincidence.
 */
function closeOutline(
  groups: readonly EqualSides[],
  outline: Outline,
  guesses: (length: number) => readonly Guess<ExactLength>[],
  canFollow: (length: number) => boolean,
): Choice | null {
  let choices: readonly Choice[] = [{ lengths: new Map(), missing: [], doubt: 0, isCertain: false }];
  for (const group of groups) {
    const possible = guesses(group.length);
    choices = extend(choices, (choice) => {
      const known = withGuesses(choice, group, possible);
      const missing = [...choice.missing, ...group.sides];
      if (missing.length > 2 || !canFollow(group.length)) return known;
      return [...known, { ...choice, missing, doubt: choice.doubt + MAX_DOUBT * group.sides.length }];
    });
  }
  const isComplete = ({ missing }: Choice) => missing.length === 0;
  return (
    bestClosed(choices.filter(isComplete), outline) ??
    bestClosed(
      choices.filter((choice) => !isComplete(choice)),
      outline,
    )
  );
}

function bestClosed(choices: readonly Choice[], outline: Outline): Choice | null {
  let best: Choice | null = null;
  for (const choice of choices) {
    if (best && best.doubt <= choice.doubt) break;
    const closed = withMissingSides(choice, outline);
    if (closed && (!best || closed.doubt < best.doubt)) best = closed;
  }
  return best;
}

/** Doubt per edge unit that a side which follows from the others is longer or shorter than the measured one. */
const DOUBT_IN_REST = 100;

/** null if the outline doesn't close, or only with lengths that are too far from the measured ones. */
function withMissingSides(choice: Choice, { lengths, headings, size: angles }: Outline): Choice | null {
  const size = commonSize([angles, ...[...choice.lengths.values()].map(sizeOfLength)]);
  if (!size) return null;
  const ring = ringOf(size.order);
  const headingOf = (side: number) => defined(headings[side], 'heading') * (size.order / angles.order);
  const sum = [...choice.lengths].reduce(
    (at, [side, length]) => ring.add(at, ring.rotate(lengthVector(length, size), headingOf(side))),
    ring.zero,
  );
  if (choice.missing.length === 0) return ring.equals(sum, ring.zero) ? choice : null;
  const found = closingLengths(sum, choice.missing.map(headingOf), size);
  if (!found) return null;
  let closed: Choice = { ...choice, missing: [] };
  for (const [i, value] of found.entries()) {
    const side = defined(choice.missing[i], 'missing side');
    const off = Math.abs(lengthValue(value) - defined(lengths[side], 'length'));
    if (off > LENGTH_TOLERANCE) return null;
    closed = withLength(closed, [side], { value, doubt: off * DOUBT_IN_REST });
  }
  return closed;
}
