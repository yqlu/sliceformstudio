import { apply, type Point } from '../../core/geometry/space.ts';
import { distance, type Line } from '../../core/geometry/vector.ts';
import type { Design } from '../../core/model/design.ts';
import { type DesignIndex, indexDesign } from '../../core/model/designIndex.ts';
import { isDrawn } from '../../core/model/tile.ts';
import type { FreeVariable, SegmentRef, Wish } from '../../core/optimize/constraint.ts';
import { handlesOf } from '../../core/optimize/handles.ts';
import { endsOf, type LineEnd, linesOf, type StrandPart } from '../../core/optimize/lines.ts';
import { keepsSomething } from '../../core/optimize/offers.ts';
import {
  freePoints,
  includes,
  lineIn,
  pointsOfWish,
  type Relation,
  wishesIn,
  wishIn,
} from '../../core/optimize/relation.ts';
import { type Adjusting, lastRun } from '../store/adjusting.ts';
import type { LinePick } from '../store/mode.ts';

/** A place on the lines that someone works on: a point that may move or not, an end that can be dragged, or both. */
export interface Spot {
  readonly at: Point<'canvas'>;
  /** The line that it is on, by its place among those. */
  readonly line: number;
  readonly point: { readonly variable: FreeVariable; readonly mayMove: boolean } | null;
  /** Only picked lines can still get shorter. */
  readonly end: LineEnd | null;
}

/** The lines that are picked, or those of the relation that is open. */
export function linesInWork(
  index: DesignIndex,
  { relations }: Adjusting,
  { picked, open }: LinePick,
): readonly SegmentRef[] {
  if (picked.length > 0) return picked.flatMap((line) => lineIn(index, line) ?? []);
  const relation = relations.find(({ id }) => id === open);
  return (relation && wishIn(index, relation)?.segments) ?? [];
}

export function spotsOf(design: Design, adjusting: Adjusting, pick: LinePick): readonly Spot[] {
  const index = indexDesign(design);
  const lines = linesInWork(index, adjusting, pick);
  const isPicked = pick.picked.length > 0;
  const kind = adjusting.relations.find(({ id }) => id === pick.open)?.kind;
  // With one line, nobody knows yet whether it is going to follow another one.
  const hasPoints = isPicked ? lines.length === 2 : kind !== undefined && !keepsSomething(kind);
  const [first, second] = lines;
  // Whatever they are going to have in common, the second one follows.
  const next = isPicked && first && second ? wishForPair([first, second]) : [];
  const free = hasPoints
    ? pointsThatMove(design, adjusting, [...wishesIn(design, adjusting.relations), ...next])
    : [];
  return lines.flatMap((segment, line) => {
    const handles = hasPoints ? handlesOf(design, segment) : null;
    const points = handles?.ok ? handles.value : [];
    const [from, to] = placeOf(index, segment);
    const ends: Spot[] = isPicked
      ? [
          { at: from, line, point: null, end: 'from' },
          { at: to, line, point: null, end: 'to' },
        ]
      : [];
    const withPoints = ends.map((spot): Spot => {
      const here = points.find(({ at }) => isSame(at, spot.at));
      return here
        ? { ...spot, point: { variable: here.variable, mayMove: includes(free, here.variable) } }
        : spot;
    });
    const others = points
      .filter(({ at }) => !ends.some((spot) => isSame(at, spot.at)))
      .map(
        ({ variable, at }): Spot => ({
          at,
          line,
          point: { variable, mayMove: includes(free, variable) },
          end: null,
        }),
      );
    return [...withPoints, ...others];
  });
}

/** px. Handles and ends are worked out in the same way, so they only differ by rounding. */
const isSame = (a: Point<'canvas'>, b: Point<'canvas'>): boolean => distance(a, b) < 0.01;

const wishForPair = (segments: readonly [SegmentRef, SegmentRef]) =>
  [{ wish: { kind: 'parallel', weight: 1, segments } }] as const;

/** What a run may move for these wishes, and what the last one had to move besides, if that was for one of them. */
export function pointsThatMove(
  design: Design,
  adjusting: Adjusting,
  wishes: readonly { readonly wish: Wish<SegmentRef>; readonly relation?: Relation }[],
): readonly FreeVariable[] {
  const run = lastRun(adjusting, design);
  const helped = wishes.flatMap(({ wish, relation }) =>
    relation && run?.result.firstMoved.includes(relation.id)
      ? pointsOfWish(design, wish).helping.filter((point) => includes(run.result.helped, point))
      : [],
  );
  const all = wishes.map(({ wish }) => wish);
  return [
    ...freePoints(design, all, adjusting.choices),
    ...(run?.choices === adjusting.choices ? helped : []),
  ];
}

/** Whether a line of a design from corner to corner is one in this design too. */
export function isLineIn(index: DesignIndex, { strand: { tile, strand }, from, to }: SegmentRef): boolean {
  const def = index.hasTile(tile) ? index.tile(tile).def : null;
  const isSame = (line: StrandPart) => line.strand === strand && line.from === from && line.to === to;
  return def !== null && isDrawn(def) && linesOf(def).some(isSame);
}

export function placeOf(
  index: DesignIndex,
  { strand: { tile, strand }, from, to }: SegmentRef,
): Line<'canvas'> {
  const placed = index.tile(tile);
  if (!isDrawn(placed.def)) throw new Error('An inferred tile has no lines of its own');
  const [start, end] = endsOf(placed.def, { strand, from, to });
  const toCanvas = index.toCanvas(placed);
  return [apply(toCanvas, start), apply(toCanvas, end)];
}
