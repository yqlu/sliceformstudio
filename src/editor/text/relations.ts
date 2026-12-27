import type { TileDefId } from '../../core/brand.ts';
import type { Design } from '../../core/model/design.ts';
import type { BrokenTiles } from '../../core/optimize/adjust.ts';
import type { ConstraintKind } from '../../core/optimize/constraint.ts';
import type { WhyNot } from '../../core/optimize/offers.ts';
import { isMet, UNITS } from '../../core/optimize/relation.ts';
import { tileNameIn } from './names.ts';

/** With a space at the end if a number follows. */
export const RELATION_NAMES: Readonly<Record<ConstraintKind, string>> = {
  collinear: 'Collinear',
  parallel: 'Parallel',
  perpendicular: 'Perpendicular',
  equalLength: 'Equal length',
  bisect: 'Bisect',
  angleOf: 'Angle of',
  lengthRatio: 'Lengths in the ratio',
  lengthDifference: 'Lengths differ by',
  keepAngle: 'Hold angle they meet constant',
  lengthOf: 'Length of',
  gradientOf: 'Slope of',
  keepLength: 'Hold length constant',
  keepGradient: 'Hold slope constant',
};

/** For fields. Nothing for a ratio. */
export const UNIT_SIGNS = { degrees: '°', px: 'px', ratio: undefined } as const;

/** With as many digits as anyone can see: 0.72 px, 41.5 px, 8.10°. */
export function amount(kind: ConstraintKind, value: number): string {
  const unit = UNITS[kind];
  const digits = unit === 'ratio' ? 3 : value < 9.995 ? 2 : value < 99.95 ? 1 : 0;
  const number = value.toFixed(digits);
  return unit === 'degrees' ? `${number}°` : unit === 'px' ? `${number} px` : number;
}

export const WHY_NOT: Readonly<Record<WhyNot, string>> = {
  dontCross: 'They don’t cross',
  nothingMoves: 'Nothing here can move',
  cantBeMeasured: 'Not possible here',
};

export const LINE_GONE = 'Its line is gone';

/** What to say when someone picks a line that has no motif of its own. */
export const INFERRED_LINE =
  'This line is inferred from the segment in its neighbor tile. Pick that one instead.';

/** How far off a relation is, and how far it was before the last run if that was about it. */
export function offText(kind: ConstraintKind, off: number, was: number | null): string {
  const nowMet = isMet(kind, off);
  const now = nowMet ? 'Met' : `${amount(kind, off)} off`;
  if (was === null) return now;
  const wasMet = isMet(kind, was);
  if (nowMet) return wasMet ? now : `${now}, was ${amount(kind, was)} off`;
  if (wasMet) return `${now}, was met`;
  // Digits that nobody sees make no difference.
  if (amount(kind, was) === amount(kind, off)) return `${now}, as before`;
  return `${amount(kind, was)} off → ${now}`;
}

export const FIRST_MOVED = 'The first line moved too';

/** What to say below the button. The search can miss a solution, so this never says that something can't be met. */
export const OUTCOMES = {
  allMet: 'All of them are met.',
  othersMet: 'All constraints on existing lines are met.',
  closer: 'This is the closest that was found.',
  nothingBetter: 'Nothing better was found. Let more points move, or move one by hand first.',
  contradiction:
    'Not all constraints are met, and this is the closest that was found. Give the one that matters most a larger weight, or remove one.',
} as const;
export const NOTHING_LEFT = 'All of these line segments are gone, so there is nothing to work out.';
export const OLD_LINES = 'The thin lines show how it was, and undo takes it all back.';

export const waitingText = (relations: number): string =>
  relations === 1
    ? 'Nothing moves until you press the button. You can add more constraints first.'
    : `All ${relations} are worked out together. Until then, nothing moves.`;

export const runningText = (tries: number): string => `Still looking for a better place, ${tries} tries.`;
export const STOPPED = 'Stopped, so the lines stay as they are.';
export const STOPPED_ON_LEAVING =
  'The lines weren’t adjusted, because you left before that was done. Nothing has changed.';
export const LIST_CLEARED = 'The list is empty now. The lines stay as they are.';
export const removedMessage = (number: number): string =>
  `Constraint ${number} is out of the list. The lines stay as they are.`;
export const RUN_FAILED =
  'The lines couldn’t be adjusted, and nothing has changed. Try again, or reload this page.';

/** Which tiles aren't all right any more after a run, and why. */
export function brokenText(design: Design, { emptied, leaving }: BrokenTiles): string {
  const tiles =
    emptied.length === 1
      ? 'An inferred tile is empty now, because the strands around it can’t go on in it.'
      : `${emptied.length} inferred tiles are empty now, because the strands around them can’t go on in them.`;
  const names = design.palette
    .filter(({ id }) => leaving.includes(id))
    .map((def) => tileNameIn(design, def).toLowerCase());
  const strands = `Some strands of the ${names.join(' and the ')} leave their tile now.`;
  return [...(emptied.length > 0 ? [tiles] : []), ...(names.length > 0 ? [strands] : [])].join(' ');
}

/** Says that a motif belongs to all copies of a tile. null if there is only one. */
export function copiesText(design: Design, def: TileDefId): string | null {
  const copies = design.groups.flatMap(({ tiles }) => tiles.filter((tile) => tile.def === def)).length;
  const tile = design.palette.find(({ id }) => id === def);
  if (!tile || copies < 2) return null;
  return `All ${copies} copies of the ${tileNameIn(design, tile).toLowerCase()} change together.`;
}
