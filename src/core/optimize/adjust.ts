import { defined, type TileDefId, type TileId } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { allTiles, indexDesign } from '../model/designIndex.ts';
import { isDrawn, type Motif } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import { strandsInside } from '../pattern/inside.ts';
import { strandsIn } from '../pattern/strandsIn.ts';
import { WORTHWHILE } from '../tolerances.ts';
import type { FreeVariable, SegmentRef, Wish } from './constraint.ts';
import type { Optimized } from './objective.ts';
import { optimizeSteps, PRECISION } from './optimize.ts';
import {
  asConstraint,
  choiceFor,
  freePoints,
  includes,
  isMet,
  offBy,
  type PointChoice,
  pointsOfWish,
  type Relation,
  wishesIn,
  withoutDoubles,
} from './relation.ts';
import { readVariable } from './variables.ts';

/** What one press of the button works on. */
export interface Task {
  /** With the lines where the run starts from. */
  readonly design: Design;
  readonly relations: readonly Relation[];
  readonly choices: readonly PointChoice[];
}

export interface Adjusted {
  /** Those that changed. */
  readonly motifs: Optimized['motifs'];
  /** The relations whose first line had to move too, by their ids. */
  readonly firstMoved: readonly number[];
  /** The points on those lines that moved. */
  readonly helped: readonly FreeVariable[];
  /** Some aren't met, but would be or come closer without the others. So it matters how much weight each one has. */
  readonly isContradiction: boolean;
  /** Tiles that were all right before. */
  readonly broken: BrokenTiles;
}

export interface BrokenTiles {
  /** Inferred ones that nothing can continue in any more. */
  readonly emptied: readonly TileId[];
  /** Definitions with strands that lie on other tiles. */
  readonly leaving: readonly TileDefId[];
}

/** Pauses after each set of motifs that was tried. */
export type Tries = Generator<void, Adjusted, void>;

/** Motifs that were found, and how good they are. */
interface Found {
  readonly design: Design;
  /** Whatever was allowed to move. */
  readonly free: readonly FreeVariable[];
  /** Those that aren't met. */
  readonly open: readonly Relation[];
  /** How far off all of them are, by weight. */
  readonly misfit: number;
}

/**
 * Changes motifs until all relations are met, or come as close as they can together. First only the points move that may.
 * If that isn't enough, the first lines of what isn't met follow too. It gives the same for every order of the relations.
 */
export function* adjustSteps({ design, relations, choices }: Task): Tries {
  const sorted = inOneOrder(design, relations).filter((relation) => canBeMeasured(design, relation));
  const wishes = wishesIn(design, sorted).map(({ wish }) => wish);
  const budget = { left: MAX_TRIES };
  const free = freePoints(design, wishes, choices);
  let best = yield* search(design, sorted, free, budget);
  const helping = wishesIn(design, best.open)
    .flatMap(({ wish }) => pointsOfWish(design, wish).helping)
    .filter((point) => !includes(free, point) && choiceFor(choices, point) !== false);
  if (helping.length > 0) {
    const more = yield* search(design, sorted, withoutDoubles([...free, ...helping]), budget);
    if (isBetter(more, best)) best = more;
  }
  const start = judge(design, best.free, sorted);
  // Every gain counts here that isn't chance. Nothing else has to move for it.
  if (!isBetter(best, start, PRECISION)) best = start;

  let isContradiction = false;
  if (sorted.length > 1) {
    for (const relation of best.open.slice(0, MAX_TRIES_ALONE / TRIES_ALONE)) {
      const alone = yield* search(design, [relation], best.free, { left: TRIES_ALONE });
      isContradiction = isBetter(alone, judge(best.design, best.free, [relation]));
      if (isContradiction) break;
    }
  }
  const helped = movedPoints(design, best).filter((point) => includes(helping, point));
  return {
    motifs: best.design.palette.flatMap(({ id, motif }, i) =>
      motif === design.palette[i]?.motif ? [] : [{ def: id, motif }],
    ),
    firstMoved: wishesIn(design, sorted).flatMap(({ relation, wish }) =>
      pointsOfWish(design, wish).helping.some((point) => includes(helped, point)) ? [relation.id] : [],
    ),
    helped,
    isContradiction,
    broken: brokenBy(design, best.design),
  };
}

/**
 * For everything that is tried to meet a list. Of 250 lists that could be met, 95 in 100 took fewer than 700, and the longest
 * 1,869. The largest motifs take a millisecond for each.
 */
const MAX_TRIES = 2000;
/** The same for each relation without the others, which only has to come a little closer than with them, and for all of those. */
const TRIES_ALONE = 400;
const MAX_TRIES_ALONE = 1200;

/** How many tries are left. */
interface Budget {
  left: number;
}

/** All relations at once. If that doesn't meet them all, it also starts from where a list ends that grows one by one. */
function* search(
  design: Design,
  relations: readonly Relation[],
  free: readonly FreeVariable[],
  budget: Budget,
): Generator<void, Found, void> {
  const atOnce = judge(yield* run(design, relations, free, budget), free, relations);
  if (atOnce.open.length === 0 || relations.length < 2) return atOnce;
  let grown = design;
  for (const last of relations.keys()) {
    grown = yield* run(grown, relations.slice(0, last + 1), free, budget);
  }
  const oneByOne = judge(grown, free, relations);
  return isBetter(oneByOne, atOnce) ? oneByOne : atOnce;
}

function* run(
  design: Design,
  relations: readonly Relation[],
  free: readonly FreeVariable[],
  budget: Budget,
): Generator<void, Design, void> {
  if (budget.left <= 0) return design;
  const constraints = wishesIn(design, relations).map(({ wish }) => asConstraint(wish, free));
  const steps = optimizeSteps(design, constraints, budget.left);
  let step = steps.next();
  for (; !step.done; step = steps.next()) {
    budget.left -= 1;
    yield;
  }
  return step.value.ok ? withMotifs(design, step.value.value.motifs) : design;
}

function judge(design: Design, free: readonly FreeVariable[], relations: readonly Relation[]): Found {
  const measured = wishesIn(design, relations).map(({ relation, wish }) => {
    const off = offBy(design, wish);
    return { relation, off: off.ok ? off.value : Number.POSITIVE_INFINITY };
  });
  return {
    design,
    free,
    open: measured.flatMap(({ relation, off }) => (isMet(relation.kind, off) ? [] : [relation])),
    misfit: measured.reduce((sum, { relation, off }) => sum + relation.weight * off, 0),
  };
}

const isBetter = (a: Found, b: Found, least: number = WORTHWHILE): boolean =>
  (a.open.length === 0 && b.open.length > 0) || a.misfit < b.misfit - least;

/** The same for a list in any order, because the search looks along one point after the other. */
const inOneOrder = (design: Design, relations: readonly Relation[]): readonly Relation[] =>
  wishesIn(design, relations)
    .map(({ relation, wish }) => ({ relation, key: keyOf(wish) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ relation }) => relation);

/** One that can't would keep all others from being worked out. */
const canBeMeasured = (design: Design, relation: Relation): boolean =>
  wishesIn(design, [relation]).some(({ wish }) => offBy(design, wish).ok);

const keyOf = (wish: Wish<SegmentRef>): string => JSON.stringify([wish.kind, wish.segments, wish]);

function movedPoints(before: Design, { design, free }: Found): readonly FreeVariable[] {
  const valueIn = ({ palette }: Design, point: FreeVariable) => {
    const def = defined(
      palette.find(({ id }) => id === point.def),
      'definition',
    );
    return isDrawn(def) ? readVariable(def, point) : null;
  };
  return free.filter((point) => {
    const [was, is] = [valueIn(before, point), valueIn(design, point)];
    return was?.some((value, i) => Math.abs(value - (is?.[i] ?? value)) > WORTHWHILE);
  });
}

export function withMotifs(design: Design, motifs: Optimized['motifs']): Design {
  if (motifs.length === 0) return design;
  const changed = new Map<TileDefId, Motif>(motifs.map(({ def, motif }) => [def, motif]));
  return {
    ...design,
    palette: design.palette.map((def) => {
      const motif = changed.get(def.id);
      return motif ? { ...def, motif } : def;
    }),
  };
}

function brokenBy(before: Design, after: Design): BrokenTiles {
  const [was, is] = [strandsIn(indexDesign(before)), strandsIn(indexDesign(after))];
  const isWithin = (design: Design, id: TileDefId) => {
    const def = design.palette.find((other) => other.id === id);
    return !def || !isDrawn(def) || strandsInside(def.shape, generateStrands(def));
  };
  return {
    emptied: allTiles(indexDesign(after)).flatMap(({ id }) =>
      is.of(id).whyEmpty && !was.of(id).whyEmpty ? [id] : [],
    ),
    leaving: after.palette.flatMap(({ id }) => (isWithin(before, id) && !isWithin(after, id) ? [id] : [])),
  };
}
