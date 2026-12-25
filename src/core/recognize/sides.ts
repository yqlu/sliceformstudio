import { defined } from '../brand.ts';
import { closingLengths } from '../exact/closing.ts';
import { ringOf } from '../exact/cyclotomicRing.ts';
import { lengthValue, lengthVector, sizeOfLength } from '../exact/length.ts';
import { commonSize, type ExactLength, type RingSize } from '../exact/ring.ts';
import { near } from '../geometry/numeric.ts';
import { RECOGNIZE } from '../tolerances.ts';
import { type Guess, MAX_DOUBT, NO_DOUBT } from './guess.ts';

/** An outline as far as it is known: its angles are exact, its sides are measured. */
export interface Outline {
  /** In edge units. */
  readonly lengths: readonly number[];
  /** Where each side points, in steps of 180°/Q. */
  readonly headings: readonly number[];
  readonly size: RingSize;
  /** The side that takes up what all others are off. null if there is none. */
  readonly rest: number | null;
}

/** Exact lengths for all sides, in order. */
export type Sides = readonly ExactLength[];

export interface PossibleSides {
  /**
   * The most likely first. There are several if the outline closes with any of them: sides can cancel each other out
   * however long they are, as in a rhombus or a rectangle, and some outlines also close if they are a little larger.
   */
  readonly choices: readonly Sides[];
  /**
   * The lengths of all other sides, without which the outline wouldn't close. Empty if there is some doubt about each of
   * them.
   */
  readonly established: readonly ExactLength[];
}

export interface GuessRules {
  /** The exact lengths that a side can have. */
  readonly guesses: (length: number, isRest: boolean) => readonly Guess<ExactLength>[];
  /** Whether a side can get whatever length follows from the others. The rest always can. */
  readonly canFollow: (length: number) => boolean;
}

/** Finds exact lengths that close an outline. null if there are none close to the measured ones. */
export function findSides(outline: Outline, rules: GuessRules): PossibleSides | null {
  const groups = equalSides(outline);
  const isFree = (group: EqualSides) => cancelOut(group, outline);
  const closed = closeOutline(
    groups.filter((group) => !isFree(group)),
    outline,
    rules,
  );
  const [first, ...others] = closed;
  if (!first) return null;
  const free = groups
    .filter(isFree)
    .map((group) => ({ group, possible: rules.guesses(group.length, group.isRest) }));
  const withFree = (choice: Choice): readonly Choice[] =>
    free.reduce(
      (choices: readonly Choice[], { group, possible }) =>
        extend(choices, (one) => withGuesses(one, group, possible)),
      [choice],
    );
  const inOrder = ({ lengths }: Choice) =>
    outline.lengths.map((_, side) => defined(lengths.get(side), 'length'));
  const isEstablished = first.isCertain && others.length === 0;
  return {
    choices: closed.flatMap(withFree).slice(0, MAX_CHOICES).map(inOrder),
    established: isEstablished ? [...new Set(first.lengths.values())] : [],
  };
}

interface EqualSides {
  readonly sides: readonly number[];
  /** Of the first one. */
  readonly length: number;
  /** It is only the side that takes up what the others are off. */
  readonly isRest: boolean;
}

/** Edge units, which is 0.025 px. The rest can be off by that much and still be meant to be as long as another side. */
const EQUAL = 5e-4;

function equalSides({ lengths, rest }: Outline): readonly EqualSides[] {
  const groups: { readonly sides: number[]; readonly length: number }[] = [];
  for (const [side, length] of lengths.entries()) {
    const group = groups.find((other) => near(other.length, length, EQUAL));
    if (group) group.sides.push(side);
    else groups.push({ sides: [side], length });
  }
  return groups.map((group) => ({ ...group, isRest: group.sides.every((side) => side === rest) }));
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
  /** One of the lengths needs proof, see Guess. */
  readonly needsProof: boolean;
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
    needsProof: choice.needsProof || guess.needsProof === true,
  }));

/** Outlines that close in any size only have a few that are close to the measured one. */
const MAX_CLOSED = 4;

/**
 * The likely lengths that close an outline. If it closes when every side is guessed on its own, or every one but the
 * rest, that is hardly ever a coincidence. Only if it doesn't, one or two sides can follow from the others.
 */
function closeOutline(
  groups: readonly EqualSides[],
  outline: Outline,
  { guesses, canFollow }: GuessRules,
): readonly Choice[] {
  let choices: readonly Choice[] = [
    { lengths: new Map(), missing: [], doubt: 0, isCertain: false, needsProof: false },
  ];
  for (const group of groups) {
    const possible = guesses(group.length, group.isRest);
    choices = extend(choices, (choice) => {
      const known = withGuesses(choice, group, possible);
      const missing = [...choice.missing, ...group.sides];
      if (missing.length > 2 || !(group.isRest || canFollow(group.length))) return known;
      return [...known, { ...choice, missing, doubt: choice.doubt + MAX_DOUBT * group.sides.length }];
    });
  }
  const isComplete = ({ missing }: Choice) => missing.length === 0;
  const lacksOnlyRest = ({ missing: [side, ...more] }: Choice) => side === outline.rest && more.length === 0;
  const proven = [...choices.filter(isComplete), ...choices.filter(lacksOnlyRest)]
    .filter((choice) => seemsClosed(choice, outline))
    .flatMap((choice) => withMissingSides(choice, outline, RECOGNIZE.lastSide) ?? []);
  const isNew = (choice: Choice, i: number) => !proven.slice(0, i).some((other) => isSame(choice, other));
  if (proven.length > 0) return proven.filter(isNew).slice(0, MAX_CLOSED);
  const others = choices.filter(
    (choice) => !isComplete(choice) && !lacksOnlyRest(choice) && !choice.needsProof,
  );
  const best = bestClosed(others, outline);
  return best ? [best] : [];
}

const isSame = (a: Choice, b: Choice): boolean =>
  [...a.lengths].every(([side, length]) =>
    near(lengthValue(length), lengthValue(defined(b.lengths.get(side), 'length')), 1e-9),
  );

/** Whether the sides lead back to the start, as far as rounding errors tell. Much faster than finding out for certain. */
function seemsClosed({ lengths, missing: [rest] }: Choice, { headings, size }: Outline): boolean {
  const angleOf = (side: number) => (defined(headings[side], 'heading') * Math.PI) / size.order;
  let [x, y] = [0, 0];
  // Seen along the rest, if that is missing. Then only what is across it has to be 0.
  const turn = rest === undefined ? 0 : angleOf(rest);
  for (const [side, length] of lengths) {
    const value = lengthValue(length);
    x += value * Math.cos(angleOf(side) - turn);
    y += value * Math.sin(angleOf(side) - turn);
  }
  return Math.abs(y) < 1e-9 && (rest !== undefined || Math.abs(x) < 1e-9);
}

function bestClosed(choices: readonly Choice[], outline: Outline): Choice | null {
  let best: Choice | null = null;
  for (const choice of choices) {
    if (best && best.doubt <= choice.doubt) break;
    const closed = withMissingSides(choice, outline, RECOGNIZE.side);
    if (closed && (!best || closed.doubt < best.doubt)) best = closed;
  }
  return best;
}

/** Doubt per edge unit that a side which follows from the others is longer or shorter than the measured one. */
const DOUBT_IN_REST = 100;

/** null if the outline doesn't close, or only with lengths that are too far from the measured ones. */
function withMissingSides(
  choice: Choice,
  { lengths, headings, size: angles }: Outline,
  tolerance: number,
): Choice | null {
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
    if (off > tolerance) return null;
    closed = withLength(closed, [side], { value, doubt: off * DOUBT_IN_REST });
  }
  return closed;
}
