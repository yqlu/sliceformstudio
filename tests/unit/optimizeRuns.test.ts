import { describe, expect, test } from 'vitest';
import { defined, degrees } from '../../src/core/brand.ts';
import { apply } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import type { Constraint } from '../../src/core/optimize/constraint.ts';
import { constraintValue } from '../../src/core/optimize/evaluate.ts';
import { createObjective } from '../../src/core/optimize/objective.ts';
import { optimize, optimizeSteps } from '../../src/core/optimize/optimize.ts';
import { powell, type Vector } from '../../src/core/optimize/search.ts';
import { strandStops } from '../../src/core/optimize/trial.ts';
import { templateFrame } from '../../src/core/pattern/customTemplate.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { expectNear, expectPoint, expectSame } from '../support/compare.ts';
import { designAt, LEGACY_REFUSED, legacyTotal } from '../support/legacyOptimizer.ts';
import {
  defOf,
  farthestOutside,
  LegacyDesign,
  optimized,
  type RecordedRun,
  type RecordedValue,
  unwrap,
  valuesOf,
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
/** The legacy app gets NaN as the angle between these segments, and then the search ends at once. */
const exactlyParallel = find('perpendicular on exactly parallel segments');
const comparable = [...runs, ...constructed].filter(
  (run) => run !== withoutStrands && run !== wrongScale && run !== exactlyParallel,
);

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
  if (typeof wanted !== 'number') expect.fail(`${where}: recorded ${wanted}`);
  expectNear(actual, wanted, Math.max(2e-6, PRECISE * Math.abs(wanted)), where);
};

type Run = Pick<RecordedRun, 'constraints' | 'outcome' | 'before' | 'after' | 'tileDefs'>;

/** Follows a recorded run step by step. Returns the design as the legacy app left it. */
function replay(
  design: Design,
  { constraints: recorded, outcome, after, tileDefs }: Run,
  legacy: LegacyDesign,
) {
  const constraints = recorded.map((constraint) => legacy.constraint(constraint, 'searched'));
  const { variables, start } = unwrap(createObjective(design, constraints));
  expect(variables).toEqual(outcome.variables.map((variable) => legacy.variable(variable)));
  expectVector(start, outcome.start, 'start');
  const varied = new Set(variables.map(({ def }) => def));
  const totalAt = (vector: Vector) =>
    legacyTotal(design, designAt(design, variables, vector), varied, constraints);

  const tried: { readonly vector: Vector; readonly total: number }[] = [];
  const search = powell(start, 0.001);
  let step = search.next();
  while (!step.done) {
    const total = totalAt(step.value);
    tried.push({ vector: step.value, total });
    step = search.next(total);
  }
  expect(tried.length).toBe(outcome.evaluations);
  expect(tried.filter(({ total }) => total === LEGACY_REFUSED).length).toBe(outcome.rejected);
  expectVector(step.value, defined(outcome.result, 'result'), 'result');
  // The legacy app keeps the last try that it didn't refuse.
  const kept = tried.findLast(({ total }) => total !== LEGACY_REFUSED)?.vector ?? start;
  if (outcome.firstTry) {
    expectVector(defined(tried[0], 'first try').vector, outcome.firstTry.vector, 'first try');
    expectValue(defined(tried[0], 'first try').total, outcome.firstTry.total, 'first total');
    expectVector(kept, outcome.applied, 'applied');
  }

  const changed = designAt(design, variables, kept);
  valuesOf(changed, constraints).forEach((value, i) => {
    expectValue(value, after?.each[i], `constraint ${i} afterwards`);
  });
  for (const { polygonID, motif: recorded, strands } of tileDefs) {
    const def = defOf(changed, legacy.def(polygonID).id);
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
  return changed;
}

describe('the search tries the same motifs as the legacy one', () => {
  test.each(comparable)('$name', (run) => {
    const legacy = open(run);
    run.constraints.forEach((constraint, i) => {
      const picked = legacy.constraint(constraint, 'picked');
      const value = unwrap(constraintValue(legacy.design, picked));
      expectValue(value, run.before.each[i], `constraint ${i} before`);
    });
    replay(legacy.design, run, legacy);
  });

  test('in the five runs of the video, one after another on the same design', () => {
    const legacy = new LegacyDesign(corpusText(video.design));
    let { design } = legacy;
    for (const run of video.runs) {
      run.constraints.forEach((recorded, i) => {
        const value = unwrap(constraintValue(design, legacy.constraint(recorded, 'searched')));
        expectValue(value, run.before.each[i], `constraint ${i} before`);
      });
      design = replay(design, run, legacy);
    }
  });
});

/** The search ends when a round gains less than this, so smaller differences are chance. */
const ROUNDING = 0.001;

/**
 * Optimizes the picked segments. No constraint may end further off than in the recording, and no strand further
 * outside its tile.
 */
function expectAsGood(design: Design, run: Run, legacy: LegacyDesign): Design {
  const { constraints: recorded, after, outcome } = run;
  const picked = recorded.map((constraint) => legacy.constraint(constraint, 'picked'));
  const result = optimized(design, picked);
  valuesOf(result.design, result.constraints).forEach((value, i) => {
    const wanted = defined(after?.each[i], 'recorded value');
    if (typeof wanted === 'string') throw new Error(`Recorded ${wanted}`);
    if (!(value <= wanted + ROUNDING)) expect.fail(`constraint ${i} ends at ${value}, recorded ${wanted}`);
  });
  const variables = outcome.variables.map((variable) => legacy.variable(variable));
  const recordedDesign = designAt(design, variables, outcome.applied);
  for (const { def } of variables) {
    const [outside, limit] = [result.design, recordedDesign].map((d) => farthestOutside(defOf(d, def)));
    expect(outside).toBeLessThan(defined(limit, 'recorded distance') + ROUNDING);
  }
  return result.design;
}

describe('every constraint ends at least as well as in the legacy app', () => {
  test.each(comparable)('$name', (run) => {
    const legacy = open(run);
    expectAsGood(legacy.design, run, legacy);
  });

  test('in the five runs of the video, one after another on the same design', () => {
    const legacy = new LegacyDesign(corpusText(video.design));
    let { design } = legacy;
    for (const run of video.runs) design = expectAsGood(design, run, legacy);
  });
});

describe('goes on where the legacy app gives up', () => {
  test.each([
    'collinear with a segment that has nothing varied',
    'equal length, varying a rosette angle and a Hankin angle',
    'two lengths',
  ])('%s', (name) => {
    const run = find(name);
    const recorded = run.after?.each.map(Number) ?? [];
    expect(Math.max(...recorded)).toBeGreaterThan(0.9);
    const legacy = open(run);
    const constraints = run.constraints.map((constraint) => legacy.constraint(constraint, 'picked'));
    const result = optimized(legacy.design, constraints);
    expect(Math.max(...valuesOf(result.design, result.constraints))).toBeLessThan(ROUNDING);
  });
});

describe('runs that the legacy app gets wrong', () => {
  test('goes on when some Hankin angles give no strands', () => {
    expect(withoutStrands.outcome.error).toContain('TypeError');
    const legacy = open(withoutStrands);
    const constraints = withoutStrands.constraints.map((c) => legacy.constraint(c, 'picked'));
    const result = optimized(legacy.design, constraints);
    const [before = 0] = valuesOf(legacy.design, constraints);
    const [after = before] = valuesOf(result.design, result.constraints);
    expect(after).toBeLessThan(before / 2);
    for (const { def } of result.motifs) {
      expect(strandStops(defOf(result.design, def)).length).toBe(
        strandStops(defOf(legacy.design, def)).length,
      );
    }
  });

  test('a template on a short side keeps its scale, so the length is reached', () => {
    const legacy = open(wrongScale);
    const constraints = wrongScale.constraints.map((c) => legacy.constraint(c, 'picked'));
    expectValue(
      defined(valuesOf(legacy.design, constraints)[0], 'value'),
      wrongScale.before.each[0],
      'before',
    );
    const result = optimized(legacy.design, constraints);
    expect(valuesOf(result.design, result.constraints)[0]).toBeLessThan(0.001);
  });

  test('exactly parallel segments are 90 degrees away from perpendicular', () => {
    expect(exactlyParallel.before.each).toEqual(['NaN']);
    const legacy = open(exactlyParallel);
    const constraints = exactlyParallel.constraints.map((c) => legacy.constraint(c, 'picked'));
    expect(valuesOf(legacy.design, constraints)[0]).toBeCloseTo(90, 5);
  });

  test('two constraints of one kind can have different targets', () => {
    const run = find('two lengths');
    const legacy = open(run);
    const constraints = run.constraints.map((c, i) => {
      const constraint = legacy.constraint(c, 'picked');
      if (constraint.kind !== 'lengthOf') throw new Error('Expected a length');
      expect(constraint.target).toBe(30); // 20 was typed first
      return i === 0 ? { ...constraint, target: 20 } : constraint;
    });
    const result = optimized(legacy.design, constraints);
    const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
    expect(sum(valuesOf(result.design, result.constraints))).toBeLessThan(
      sum(valuesOf(legacy.design, constraints)),
    );
  });
});

describe('a refused step', () => {
  // Below 60 degrees the star would get another depth.
  const run = find('parallel, varying a star angle');
  const legacy = open(run);
  const [parallel] = run.constraints.map((constraint) => legacy.constraint(constraint, 'picked'));
  const weighing = (weight: number): Constraint => ({ ...defined(parallel, 'constraint'), weight });

  test.each([1, 1e9, 1e12, 1e300])('is worse than any other if the weight is %d', (weight) => {
    const { start, scoreAt } = unwrap(createObjective(legacy.design, [weighing(weight)]));
    expect(scoreAt(start.map((angle) => angle - 30)).total).toBeGreaterThan(scoreAt(start).total);
  });

  test('never attracts the search, however far off the start is', () => {
    const { design } = optimized(legacy.design, [weighing(1e12)]);
    expect(valuesOf(legacy.design, [weighing(1)])[0]).toBeCloseTo(30, 3);
    expect(valuesOf(design, [weighing(1)])[0]).toBeLessThan(0.1);
  });
});

describe('an angle', () => {
  // The slider of a Hankin motif goes from 0 to 90 degrees.
  const run = find('length of 20 px on a strand that strip view has straightened');
  const legacy = open(run);
  const constraint = legacy.constraint(defined(run.constraints[0], 'constraint'), 'picked');
  const def = defined(constraint.vary[0], 'variable').def;
  const endsAt = (startAngle: number, target: number) => {
    const { motif } = defOf(legacy.design, def);
    if (motif.kind !== 'hankin' || constraint.kind !== 'lengthOf')
      throw new Error('Another run was expected');
    const design = withMotifs(legacy.design, [{ def, motif: { ...motif, angle: degrees(startAngle) } }]);
    const length = [{ ...constraint, target }];
    const result = optimized(design, length);
    const after = defOf(result.design, def).motif;
    const [was = 0] = valuesOf(design, length);
    const [is = 0] = valuesOf(result.design, result.constraints);
    return { angle: 'angle' in after ? after.angle : Number.NaN, better: is < was - ROUNDING };
  };

  test('stays within the range of its slider, which the legacy app leaves', () => {
    expect(run.outcome.applied[0]).toBeGreaterThan(100);
    const { angle, better } = endsAt(54.9, 20);
    expect(angle).toBeGreaterThan(54.9);
    expect(angle).toBeLessThanOrEqual(90);
    expect(better).toBe(true);
  });

  test('that a file has outside of the range can move towards it, but not further away', () => {
    // The segment gets longer towards 90 degrees.
    const towards = endsAt(105, 16);
    expect(towards.better).toBe(true);
    expect(towards.angle).toBeLessThan(104);
    const away = endsAt(105, 0);
    expect(away.better).toBe(false);
    expect(away.angle).toBeCloseTo(105, 3);
  });
});

describe('a run', () => {
  const run = find('bisect, varying a template');
  const legacy = open(run);
  const constraints = run.constraints.map((constraint) => legacy.constraint(constraint, 'picked'));

  test('pauses after every try and can be given up', () => {
    const progress = [...optimizeSteps(legacy.design, constraints)];
    expect(progress.length).toBeGreaterThan(run.outcome.evaluations);
    expect(progress.map(({ tried }) => tried)).toEqual(progress.map((_, i) => i + 1));
    const best = progress.map((p) => p.best);
    expect(best).toEqual([...best].sort((a, b) => b - a));

    const steps = optimizeSteps(legacy.design, constraints);
    steps.next();
    steps.return({ ok: true, value: { motifs: [], constraints } });
    expect(steps.next().done).toBe(true);
  });

  test('leaves the design alone and returns only the motifs it varied', () => {
    const before = JSON.stringify(legacy.design);
    const { motifs } = unwrap(optimize(legacy.design, constraints));
    expect(JSON.stringify(legacy.design)).toBe(before);
    expect(motifs.map(({ def }) => def)).toEqual([
      ...new Set(constraints.flatMap(({ vary }) => vary.map(({ def }) => def))),
    ]);
  });

  test('stops after 2000 tries with the best motifs so far', () => {
    // A negative weight rewards the segments for being further and further from one line.
    const collinear = find('collinear with both varied');
    const foliage = open(collinear);
    const vary = [0, 1].flatMap((template) =>
      [0, 1].map((point) => ({ kind: 'controlPoint', def: foliage.def(3).id, template, point }) as const),
    );
    const endless = collinear.constraints.map((c) => ({
      ...foliage.constraint(c, 'picked'),
      weight: -1,
      vary,
    }));
    const steps = optimizeSteps(foliage.design, endless);
    let tried = 0;
    let step = steps.next();
    for (; !step.done; step = steps.next()) tried = step.value.tried;
    expect(tried).toBe(2000);
    const { motifs, constraints: after } = unwrap(step.value);
    expect(valuesOf(withMotifs(foliage.design, motifs), after)[0]).toBeGreaterThan(30);
  });

  test('returns the best motifs that it tried', () => {
    const { motifs, constraints: after } = unwrap(optimize(legacy.design, constraints));
    const { start, scoreAt } = unwrap(createObjective(withMotifs(legacy.design, motifs), after));
    const best = [...optimizeSteps(legacy.design, constraints)].at(-1)?.best;
    expect(scoreAt(start).total).toBeCloseTo(defined(best, 'best total'), 9);
  });

  test('that improves nothing changes nothing, where the legacy app moves a point by 0.0001', () => {
    // The two segments stay parallel however the point moves.
    const [x, y] = exactlyParallel.outcome.start;
    expect(exactlyParallel.outcome.applied).toEqual([x, defined(y, 'y') - 0.0001]);
    const parallel = open(exactlyParallel);
    const picked = exactlyParallel.constraints.map((c) => parallel.constraint(c, 'picked'));
    expect(picked.flatMap(({ vary }) => vary).length).toBeGreaterThan(0);
    expect(unwrap(optimize(parallel.design, picked))).toEqual({ motifs: [], constraints: picked });
  });

  test('on constraints that are already met changes nothing', () => {
    const first = optimized(legacy.design, constraints);
    expect(first.motifs.length).toBe(1);
    expect(optimized(first.design, first.constraints).motifs).toEqual([]);
  });

  test('without anything to vary changes nothing', () => {
    expect(optimize(legacy.design, [])).toEqual({ ok: true, value: { motifs: [], constraints: [] } });
  });
});
