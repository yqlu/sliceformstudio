import { defined, err, ok, type Result, type TileDefId } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import type { Motif, TileDef } from '../model/tile.ts';
import type { Constraint, FreeVariable } from './constraint.ts';
import { evaluate } from './evaluate.ts';
import { sameVariable } from './handles.ts';
import { repulsion } from './repulsion.ts';
import type { Vector } from './search.ts';
import { asDesigned, type ConstraintProblem, strandStops } from './trial.ts';
import { readVariable, sizeOf, withinRange, writeVariable } from './variables.ts';

/**
 * The total for motifs that change the order of corners and crossings on any strand, that leave a tile without
 * strands, that are outside their slider's range, or for which a constraint can't be measured. Worse than any
 * other total.
 */
export const REFUSED = Number.POSITIVE_INFINITY;

/** In the form that the setMotifs command takes. */
export type NewMotifs = readonly { readonly def: TileDefId; readonly motif: Motif }[];

/** What the search minimizes, as a function of all free variables in one vector. */
export interface Objective {
  readonly variables: readonly FreeVariable[];
  readonly start: Vector;
  /** The weighted sum of all constraints, plus the repulsion inside each varied definition. */
  totalAt(vector: Vector): number;
  motifsAt(vector: Vector): NewMotifs;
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
  const varied = new Map<TileDefId, TileDef>();
  for (const [i, constraint] of constraints.entries()) {
    const value = evaluate(asDesigned(index), constraint);
    if (!value.ok) return err({ constraint: i, problem: value.error });
    for (const variable of constraint.vary) {
      if (variables.some((other) => sameVariable(variable, other))) continue;
      const def = index.hasDef(variable.def) ? index.def(variable.def) : undefined;
      const values = def && readVariable(def, variable);
      if (!values) return err({ constraint: i, problem: { kind: 'missingVariable', variable } });
      variables.push(variable);
      start.push(...values);
      varied.set(def.id, def);
    }
  }
  const sequences = new Map([...varied.values()].map((def) => [def.id, stopSequence(def)]));

  const defsAt = (vector: Vector): ReadonlyMap<TileDefId, TileDef> => {
    const defs = new Map(varied);
    let used = 0;
    for (const variable of variables) {
      const def = defined(defs.get(variable.def), 'varied definition');
      const values = vector.slice(used, used + sizeOf(variable));
      defs.set(def.id, writeVariable(def, variable, values));
      used += values.length;
    }
    return defs;
  };

  return ok({
    variables,
    start,
    totalAt: (vector) => {
      const replaced = defsAt(vector);
      const defs = [...replaced.values()];
      if (!defs.every((def) => withinRange(defined(varied.get(def.id), 'varied definition'), def))) {
        return REFUSED;
      }
      if (!defs.every((def) => stopSequence(def) === sequences.get(def.id))) return REFUSED;
      let total = 0;
      for (const constraint of constraints) {
        const value = evaluate({ index, replaced }, constraint);
        if (!value.ok) return REFUSED;
        total += constraint.weight * value.value;
      }
      return defs.reduce((sum, def) => sum + repulsion(def), total);
    },
    motifsAt: (vector) => [...defsAt(vector).values()].map(({ id, motif }) => ({ def: id, motif })),
  });
}

/**
 * Which stops of each strand are crossings. Segments are counted in stops, so they only keep their meaning
 * as long as this stays the same.
 */
const stopSequence = (def: TileDef): string =>
  strandStops(def)
    .map(({ stops }) => stops.map((stop) => (stop.crossing ? 'x' : 'o')).join(''))
    .join(' ');
