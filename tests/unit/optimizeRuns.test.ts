import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { apply } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import type { Constraint } from '../../src/core/optimize/constraint.ts';
import { constraintValue } from '../../src/core/optimize/evaluate.ts';
import { createObjective, REFUSED } from '../../src/core/optimize/objective.ts';
import { optimize, optimizeSteps } from '../../src/core/optimize/optimize.ts';
import { powell, type Vector } from '../../src/core/optimize/search.ts';
import { strandStops } from '../../src/core/optimize/trial.ts';
import { templateFrame } from '../../src/core/pattern/customTemplate.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { expectNear, expectPoint, expectSame } from '../support/compare.ts';
import {
  defOf,
  LegacyDesign,
  type RecordedRun,
  type RecordedValue,
  unwrap,
  withMotifs,
} from '../support/optimize.ts';
import { corpusText, recordedScenario } from '../support/recordings.ts';

const { runs, constructed } = recordedScenario<{
  readonly runs: readonly RecordedRun[];
  readonly constructed: readonly RecordedRun[];
}>('optimize-constraints');
const video = recordedScenario<{
  readonly design: string;
  readonly runs: readonly Omit<RecordedRun, 'name' | 'design'>[];
}>('optimize-video');

const find = (start: string) =>
  defined(
    [...runs, ...constructed].find(({ name }) => name.startsWith(start)),
    start,
  );
/** The legacy app throws halfway through this one. */
const withoutStrands = find('a Hankin angle that leaves the motif without strands');
/** The legacy app reads the scale of the motif from a form that belongs to another tile. */
const wrongScale = find('a template that starts on a 50 px side');
const comparable = [...runs, ...constructed].filter((run) => run !== withoutStrands && run !== wrongScale);

const open = (run: RecordedRun) => new LegacyDesign(run.slfm ?? corpusText(run.design));

/**
 * The search is deterministic, so everything has to agree to about as many digits as were recorded. Each
 * comparison of two totals decides where it goes next, and a wrong one would show up long before the end.
 */
const PRECISE = 1e-7;
/** Motifs are recorded with 6 decimals. */
const ROUNDED = 1e-6;
const expectVector = (actual: Vector, wanted: Vector, where: string) => {
  expectSame(actual.length, wanted.length, `${where} size`);
  wanted.forEach((x, i) => {
    expectNear(actual[i] ?? Number.NaN, x, PRECISE, `${where} ${i}`);
  });
};
/**
 * An angle near 0 is less precise. Its cosine is only good to a few units in the 16th digit, and there these
 * are worth up to 0.000002 degrees.
 */
const expectValue = (actual: number, wanted: RecordedValue | undefined, where: string) => {
  if (typeof wanted === 'number') {
    expectNear(actual, wanted, Math.max(2e-6, PRECISE * Math.abs(wanted)), where);
  } else {
    expectSame(Number.isNaN(actual), wanted === 'NaN', `${where} is not a number`);
  }
};

/** Follows a recorded run step by step. Returns the design as it is afterwards. */
function replay(
  design: Design,
  constraints: readonly Constraint[],
  { outcome, after, tileDefs }: Pick<RecordedRun, 'outcome' | 'after' | 'tileDefs'>,
  legacy: LegacyDesign,
): Design {
  const { variables, start, totalAt } = unwrap(createObjective(design, constraints));
  expect(variables).toEqual(outcome.variables.map((variable) => legacy.variable(variable)));
  expectVector(start, outcome.start, 'start');
  const tried: { readonly vector: Vector; readonly total: number }[] = [];
  const search = powell(start, 0.001);
  let step = search.next();
  while (!step.done) {
    const total = totalAt(step.value);
    tried.push({ vector: step.value, total });
    step = search.next(total);
  }
  expect(tried.length).toBe(outcome.evaluations);
  expect(tried.filter(({ total }) => total === REFUSED).length).toBe(outcome.rejected);
  expectVector(step.value, defined(outcome.result, 'result'), 'result');
  if (outcome.firstTry) {
    expectVector(defined(tried[0], 'first try').vector, outcome.firstTry.vector, 'first try');
    expectValue(defined(tried[0], 'first try').total, outcome.firstTry.total, 'first total');
    const accepted = tried.findLast(({ total }) => total !== REFUSED);
    expectVector(defined(accepted, 'accepted try').vector, outcome.applied, 'applied');
  }

  const optimized = withMotifs(design, unwrap(optimize(design, constraints)));
  constraints.forEach((constraint, i) => {
    expectValue(unwrap(constraintValue(optimized, constraint)), after?.each[i], `constraint ${i} afterwards`);
  });
  for (const { polygonID, motif: recorded, strands } of tileDefs) {
    const def = defOf(optimized, legacy.def(polygonID).id);
    if ('angle' in def.motif) expectNear(def.motif.angle, recorded.param1, ROUNDED, 'angle');
    if (def.motif.kind === 'custom') {
      def.motif.templates.forEach((template, t) => {
        const frame = templateFrame(def.shape, template);
        const points = defined(recorded.templates?.[t], 'template').points;
        expectSame(template.controlPoints.length, points.length, 'control points');
        points.forEach(([x, y], p) => {
          const mine = apply(frame, defined(template.controlPoints[p], 'control point'));
          expectPoint(mine, [x, y], ROUNDED, `template ${t} point ${p}`);
        });
      });
    }
    const generated = generateStrands(def);
    expectSame(generated.length, strands.length, 'strands');
    strands.forEach(({ start: from, corners, end }, s) => {
      const vertices = defined(generated[s], 'strand').vertices.flatMap(({ x, y }) => [x, y]);
      const wanted = [from.point, ...corners, end.point].flat();
      expectSame(vertices.length, wanted.length, `corners of strand ${s}`);
      // One step of the rounding to 6 decimals of an edge is 0.00005 px. Noise can decide its direction.
      wanted.forEach((x, i) => {
        expectNear(vertices[i] ?? Number.NaN, x, 1e-4, `strand ${s} coordinate ${i}`);
      });
    });
  }
  return optimized;
}

describe('recorded runs', () => {
  test.each(comparable)('$name', (run) => {
    const legacy = open(run);
    run.constraints.forEach((constraint, i) => {
      const picked = legacy.constraint(constraint, 'picked');
      const value = unwrap(constraintValue(legacy.design, picked));
      expectValue(value, run.before.each[i], `constraint ${i} before`);
    });
    const constraints = run.constraints.map((constraint) => legacy.constraint(constraint, 'searched'));
    replay(legacy.design, constraints, run, legacy);
  });

  test('the five runs of the video, one after another on the same design', () => {
    const legacy = new LegacyDesign(corpusText(video.design));
    let { design } = legacy;
    for (const run of video.runs) {
      const constraints = run.constraints.map((constraint) => legacy.constraint(constraint, 'searched'));
      constraints.forEach((constraint, i) => {
        expectValue(
          unwrap(constraintValue(design, constraint)),
          run.before.each[i],
          `constraint ${i} before`,
        );
      });
      design = replay(design, constraints, run, legacy);
    }
  });
});

describe('runs that the legacy app gets wrong', () => {
  test('goes on when some Hankin angles give no strands', () => {
    expect(withoutStrands.outcome.error).toContain('TypeError');
    const legacy = open(withoutStrands);
    const constraints = withoutStrands.constraints.map((c) => legacy.constraint(c, 'searched'));
    const { start, totalAt } = unwrap(createObjective(legacy.design, constraints));
    expectValue(totalAt(defined(withoutStrands.outcome.firstTry, 'try').vector), 59.9999471069, 'first try');

    const motifs = unwrap(optimize(legacy.design, constraints));
    const optimized = withMotifs(legacy.design, motifs);
    const after = unwrap(createObjective(optimized, constraints));
    expect(after.totalAt(after.start)).toBeLessThan(totalAt(start) / 2);
    for (const { def } of motifs) {
      expect(strandStops(defOf(optimized, def)).length).toBe(strandStops(defOf(legacy.design, def)).length);
    }
  });

  test('a template on a short side keeps its scale, so the length is reached', () => {
    const legacy = open(wrongScale);
    const constraints = wrongScale.constraints.map((c) => legacy.constraint(c, 'searched'));
    const value = (design: Design) => unwrap(constraintValue(design, defined(constraints[0], 'constraint')));
    expectValue(value(legacy.design), wrongScale.before.each[0], 'before');
    const optimized = withMotifs(legacy.design, unwrap(optimize(legacy.design, constraints)));
    expect(value(optimized)).toBeLessThan(0.001);
  });

  test('two constraints of one kind can have different targets', () => {
    const run = find('two lengths');
    const legacy = open(run);
    const constraints = run.constraints.map((c) => legacy.constraint(c, 'searched'));
    expect(constraints.map((c) => ('target' in c ? c.target : null))).toEqual([30, 30]); // 20 was typed first
    const typed = constraints.map((c, i) => (i === 0 ? { ...c, target: 20 } : c) as Constraint);
    const optimized = withMotifs(legacy.design, unwrap(optimize(legacy.design, typed)));
    const { start, totalAt } = unwrap(createObjective(legacy.design, typed));
    const after = unwrap(createObjective(optimized, typed));
    expect(after.totalAt(after.start)).toBeLessThan(totalAt(start));
  });
});

describe('a run', () => {
  const run = find('bisect, varying a template');
  const legacy = open(run);
  const constraints = run.constraints.map((constraint) => legacy.constraint(constraint, 'searched'));

  test('pauses after every try and can be given up', () => {
    const progress = [...optimizeSteps(legacy.design, constraints)];
    expect(progress.map(({ tried }) => tried)).toEqual(
      Array.from({ length: run.outcome.evaluations }, (_, i) => i + 1),
    );
    const best = progress.map((p) => p.best);
    expect(best).toEqual([...best].sort((a, b) => b - a));

    const steps = optimizeSteps(legacy.design, constraints);
    steps.next();
    steps.return({ ok: true, value: [] });
    expect(steps.next().done).toBe(true);
  });

  test('leaves the design alone and returns only the motifs it varied', () => {
    const before = JSON.stringify(legacy.design);
    const motifs = unwrap(optimize(legacy.design, constraints));
    expect(JSON.stringify(legacy.design)).toBe(before);
    expect(motifs.map(({ def }) => def)).toEqual([
      ...new Set(constraints.flatMap(({ vary }) => vary.map(({ def }) => def))),
    ]);
  });

  test('without anything to vary changes nothing', () => {
    expect(optimize(legacy.design, [])).toEqual({ ok: true, value: [] });
  });
});
