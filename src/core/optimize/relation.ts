import { ok, type Result } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { type DesignIndex, indexDesign } from '../model/designIndex.ts';
import { type DrawnDef, isDrawn } from '../model/tile.ts';
import { MET } from '../tolerances.ts';
import {
  type Constraint,
  type ConstraintKind,
  type FreeVariable,
  type SegmentRef,
  type Wish,
  withSegments,
} from './constraint.ts';
import { constraintValue } from './evaluate.ts';
import { followPart } from './follow.ts';
import { handlesOf, sameVariable } from './handles.ts';
import type { ConstraintProblem } from './trial.ts';

/** A line as someone picked it. */
export interface PickedLine {
  readonly segment: SegmentRef;
  /** The tile as it was then. The strand and the places on it are counted in that motif. */
  readonly def: DrawnDef;
}

/** What two lines should have in common, or how one should be. It outlasts changes of the motifs. */
export type Relation = Wish<PickedLine> & { readonly id: number };

/** A point that someone has let move or told to stay. */
export interface PointChoice {
  readonly variable: FreeVariable;
  readonly mayMove: boolean;
}

/** Where a picked line is now. null if its tile or its strand is gone. */
export function lineIn(index: DesignIndex, { segment, def }: PickedLine): SegmentRef | null {
  const { tile, strand } = segment.strand;
  if (!index.hasTile(tile)) return null;
  const now = index.tile(tile).def;
  const part = isDrawn(now) ? followPart(def, now, { ...segment, strand }) : null;
  return part && { strand: { tile, strand: part.strand }, from: part.from, to: part.to };
}

/** A line picked in the design as it is. null if its tile has no lines of its own. */
export function pickedIn(index: DesignIndex, segment: SegmentRef): PickedLine | null {
  const { def } = index.tile(segment.strand.tile);
  return isDrawn(def) ? { segment, def } : null;
}

/** What a relation wants of the lines as they are now. null if one of them is gone. */
export function wishIn(index: DesignIndex, relation: Relation): Wish<SegmentRef> | null {
  const found = withSegments(relation, (line) => lineIn(index, line));
  const isWhole = (wish: Wish<SegmentRef | null>): wish is Wish<SegmentRef> =>
    wish.segments.every((segment) => segment !== null);
  return isWhole(found) ? found : null;
}

/** What the value of each kind is measured in. */
export const UNITS = {
  parallel: 'degrees',
  perpendicular: 'degrees',
  collinear: 'px',
  equalLength: 'px',
  bisect: 'px',
  keepGradient: 'degrees',
  keepLength: 'px',
  keepAngle: 'degrees',
  gradientOf: 'degrees',
  lengthOf: 'px',
  angleOf: 'degrees',
  lengthRatio: 'ratio',
  lengthDifference: 'px',
} as const satisfies Readonly<Record<ConstraintKind, keyof typeof MET>>;

/** How far off a wish is, in its unit. Always measured from the first line, whatever may move. */
export function offBy(design: Design, wish: Wish<SegmentRef>): Result<number, ConstraintProblem> {
  const value = constraintValue(design, asConstraint({ ...wish, weight: 1 }, []));
  // The search counts this one ten times.
  return value.ok && wish.kind === 'keepGradient' ? ok(value.value / 10) : value;
}

export const isMet = (kind: ConstraintKind, off: number): boolean => off < MET[UNITS[kind]];

/** Lines have no direction, so 120 degrees between two are the same as 60. */
export const asConstraint = (wish: Wish<SegmentRef>, vary: readonly FreeVariable[]): Constraint =>
  wish.kind === 'angleOf' || wish.kind === 'gradientOf'
    ? { ...wish, vary, target: Math.min(wish.target, 180 - wish.target) }
    : { ...wish, vary };

/** What can be varied to change a line. */
export function pointsOn(design: Design, segment: SegmentRef): readonly FreeVariable[] {
  const handles = handlesOf(design, segment);
  return handles.ok ? withoutDoubles(handles.value.map(({ variable }) => variable)) : [];
}

/** The points of a wish by what they do if nobody says anything else. */
export interface PointsOfWish {
  /** They may move. */
  readonly following: readonly FreeVariable[];
  /** They move only if it isn't enough that the others do. */
  readonly helping: readonly FreeVariable[];
}

/** The second line follows the first. If that has no point, because it runs from edge to edge, it is the other way round. */
export function pointsOfWish(design: Design, { kind, segments }: Wish<SegmentRef>): PointsOfWish {
  if (kind === 'keepAngle' || kind === 'keepGradient' || kind === 'keepLength')
    return { following: [], helping: [] };
  const [first, second] = segments;
  const [points, others] = [pointsOn(design, first), second ? pointsOn(design, second) : []];
  if (others.length === 0) return { following: points, helping: [] };
  return { following: others, helping: points.filter((point) => !includes(others, point)) };
}

/** Those that are still about a point on one of these lines. A line that is gone for now can come back, so it keeps its own. */
export function choicesOn(
  design: Design,
  lines: readonly PickedLine[],
  choices: readonly PointChoice[],
): readonly PointChoice[] {
  if (choices.length === 0) return choices;
  const index = indexDesign(design);
  const found = lines.map((line) => ({ line, segment: lineIn(index, line) }));
  const points = found.flatMap(({ segment }) => (segment ? pointsOn(design, segment) : []));
  const gone = found.flatMap(({ line, segment }) => (segment ? [] : [line.def.id]));
  const kept = choices.filter(({ variable }) => includes(points, variable) || gone.includes(variable.def));
  return kept.length < choices.length ? kept : choices;
}

/** All points that a list of wishes lets move. */
export function freePoints(
  design: Design,
  wishes: readonly Wish<SegmentRef>[],
  choices: readonly PointChoice[],
): readonly FreeVariable[] {
  const all = wishes.map((wish) => pointsOfWish(design, wish));
  const following = all.flatMap((points) => points.following);
  return withoutDoubles(all.flatMap((points) => [...points.following, ...points.helping])).filter(
    (point) => choiceFor(choices, point) ?? includes(following, point),
  );
}

export const choiceFor = (choices: readonly PointChoice[], point: FreeVariable): boolean | undefined =>
  choices.find(({ variable }) => sameVariable(variable, point))?.mayMove;

export const includes = (points: readonly FreeVariable[], point: FreeVariable): boolean =>
  points.some((other) => sameVariable(other, point));

export const withoutDoubles = (points: readonly FreeVariable[]): readonly FreeVariable[] =>
  points.filter((point, i) => points.findIndex((other) => sameVariable(other, point)) === i);

export const wishesIn = (
  design: Design,
  relations: readonly Relation[],
): readonly { readonly relation: Relation; readonly wish: Wish<SegmentRef> }[] => {
  const index = indexDesign(design);
  return relations.flatMap((relation) => {
    const wish = wishIn(index, relation);
    return wish ? [{ relation, wish }] : [];
  });
};
