import { assertNever, defined, err, ok, type Result, type TileDefId } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { type DrawnDef, isDrawn, type Motif } from '../model/tile.ts';
import type { Constraint, FreeVariable, SegmentRef } from './constraint.ts';
import { evaluate } from './evaluate.ts';
import { followStrands } from './follow.ts';
import { sameVariable } from './handles.ts';
import { repulsion } from './repulsion.ts';
import type { Vector } from './search.ts';
import { asDesigned, type ConstraintProblem, type Replacement } from './trial.ts';
import { readVariable, sizeOf, withinRange, writeVariable } from './variables.ts';

/**
 * The total for motifs that rearrange a strand or leave a tile without strands, that are outside their
 * slider's range, or for which a constraint can't be measured. Worse than any other total.
 */
export const REFUSED = Number.POSITIVE_INFINITY;

export interface Optimized {
  /** The motifs that changed, in the form that the setMotifs command takes. */
  readonly motifs: readonly { readonly def: TileDefId; readonly motif: Motif }[];
  /** The same constraints for the new motifs, which can number their strands in another order. */
  readonly constraints: readonly Constraint[];
}

/** How far a set of motifs is from what the user wants. Both are REFUSED if it may not be used. */
export interface Score {
  /** The weighted sum of all constraints. */
  readonly misfit: number;
  /** What the search minimizes: the misfit, plus the repulsion inside each varied definition. */
  readonly total: number;
}

/** What to minimize, as a function of all free variables in one vector. */
export interface Objective {
  readonly variables: readonly FreeVariable[];
  readonly start: Vector;
  scoreAt(vector: Vector): Score;
  /** null where the score is REFUSED. */
  resultAt(vector: Vector): Optimized | null;
}

export interface OptimizeError {
  /** Position in the list of constraints. */
  readonly constraint: number;
  readonly problem: ConstraintProblem;
}

export function createObjective(
  design: Design,
  constraints: readonly Constraint[],
): Result<Objective, OptimizeError> {
  const index = indexDesign(design);
  const variables: FreeVariable[] = [];
  const start: number[] = [];
  const varied = new Map<TileDefId, DrawnDef>();
  for (const [i, constraint] of constraints.entries()) {
    const value = evaluate(asDesigned(index), constraint);
    if (!value.ok) return err({ constraint: i, problem: value.error });
    for (const variable of constraint.vary) {
      if (variables.some((other) => sameVariable(variable, other))) continue;
      const def = index.hasDef(variable.def) ? index.def(variable.def) : undefined;
      const values = def && isDrawn(def) ? readVariable(def, variable) : null;
      if (!def || !isDrawn(def) || !values)
        return err({ constraint: i, problem: { kind: 'missingVariable', variable } });
      variables.push(variable);
      start.push(...values);
      varied.set(def.id, def);
    }
  }

  const motifsAt = (vector: Vector): ReadonlyMap<TileDefId, DrawnDef> => {
    const defs = new Map(varied);
    let used = 0;
    for (const variable of variables) {
      const def = defined(defs.get(variable.def), 'varied definition');
      const from = used;
      used += sizeOf(variable);
      const values = vector.slice(from, used);
      // Writing a control point back where it was can change its last digits.
      if (values.every((x, i) => x === start[from + i])) continue;
      defs.set(def.id, writeVariable(def, variable, values));
    }
    return defs;
  };

  /** null if one of the motifs may not be used. */
  const replacementsAt = (vector: Vector): ReadonlyMap<TileDefId, Replacement> | null => {
    const replaced = new Map<TileDefId, Replacement>();
    for (const def of motifsAt(vector).values()) {
      const original = defined(varied.get(def.id), 'varied definition');
      const places = withinRange(original, def) ? followStrands(original, def) : null;
      if (!places) return null;
      replaced.set(def.id, { def, places });
    }
    return replaced;
  };

  return ok({
    variables,
    start,
    scoreAt: (vector) => {
      const refused = { misfit: REFUSED, total: REFUSED };
      const replaced = replacementsAt(vector);
      if (!replaced) return refused;
      let misfit = 0;
      for (const constraint of constraints) {
        const value = evaluate({ index, replaced }, constraint);
        if (!value.ok) return refused;
        misfit += constraint.weight * value.value;
      }
      return { misfit, total: [...replaced.values()].reduce((sum, { def }) => sum + repulsion(def), misfit) };
    },
    resultAt: (vector) => {
      const replaced = replacementsAt(vector);
      return (
        replaced && {
          motifs: [...replaced.values()]
            .filter(({ def }) => def !== varied.get(def.id))
            .map(({ def }) => ({ def: def.id, motif: def.motif })),
          constraints: constraints.map((constraint) =>
            withSegments(constraint, (segment) => {
              const { tile, strand } = segment.strand;
              const place = replaced.get(index.tile(tile).def.id)?.places[strand] ?? strand;
              return { ...segment, strand: { tile, strand: place } };
            }),
          ),
        }
      );
    },
  });
}

function withSegments(constraint: Constraint, change: (segment: SegmentRef) => SegmentRef): Constraint {
  switch (constraint.kind) {
    case 'keepGradient':
    case 'keepLength':
    case 'gradientOf':
    case 'lengthOf':
      return { ...constraint, segments: [change(constraint.segments[0])] };
    case 'parallel':
    case 'perpendicular':
    case 'collinear':
    case 'equalLength':
    case 'bisect':
    case 'keepAngle':
    case 'angleOf':
    case 'lengthRatio':
    case 'lengthDifference':
      return { ...constraint, segments: [change(constraint.segments[0]), change(constraint.segments[1])] };
    default:
      return assertNever(constraint);
  }
}
