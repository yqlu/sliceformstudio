import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, strandIndex, tileDefId, tileId } from '../../src/core/brand.ts';
import { apply, compose, identity, rotation, translation } from '../../src/core/geometry/space.ts';
import { add } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { isDrawn, type TileDef } from '../../src/core/model/tile.ts';
import type { Constraint, SegmentRef } from '../../src/core/optimize/constraint.ts';
import { constraintValue, DEFAULT_WEIGHTS, originalOf } from '../../src/core/optimize/evaluate.ts';
import { handlesOf, sameVariable } from '../../src/core/optimize/handles.ts';
import { angleBetweenLines, collinearity, gradient } from '../../src/core/optimize/measure.ts';
import { createObjective, type Objective, REFUSED } from '../../src/core/optimize/objective.ts';
import { optimize, optimizeSteps } from '../../src/core/optimize/optimize.ts';
import type { Vector } from '../../src/core/optimize/search.ts';
import { asDesigned, locate } from '../../src/core/optimize/trial.ts';
import { readVariable, writeVariable } from '../../src/core/optimize/variables.ts';
import { mustRun } from '../support/commands.ts';
import { expectPoint, expectSame, idSource, openCorpus } from '../support/compare.ts';
import { crowding, strandStops, strandsOn } from '../support/drawn.ts';
import {
  designAt,
  LEGACY_REFUSED,
  legacyEdgePenalty,
  legacyTotal,
  penaltyOfDrawnCorners,
} from '../support/legacyOptimizer.ts';
import {
  allTiles,
  CONSTRAINT_KINDS,
  defOf,
  LegacyDesign,
  makeConstraint,
  pickSegment,
  type RecordedConstraint,
  type RecordedRun,
  type RecordedSegmentRef,
  type RecordedValue,
  type RecordedVariable,
  unwrap,
  withOneTile,
} from '../support/optimize.ts';
import { corpusText, DESIGNS, recordedDesign, recordedScenario } from '../support/recordings.ts';

interface RecordedProbe {
  readonly offset: Vector;
  readonly vector: Vector;
  readonly total: RecordedValue;
  readonly values?: readonly RecordedValue[];
  readonly repulsion?: readonly { readonly polygonID: number; readonly force: number }[];
}
type CollinearCase = 'firstFixed' | 'secondFixed' | 'bothVaried';
const probes = recordedScenario<{
  readonly totals: readonly {
    readonly name: string;
    readonly design: string;
    readonly constraints: readonly RecordedConstraint[];
    readonly variables: readonly RecordedVariable[];
    readonly loaded: Required<Pick<RecordedProbe, 'values' | 'repulsion'>>;
    readonly start: RecordedProbe;
    readonly probes: readonly RecordedProbe[];
  }[];
  readonly evaluate: {
    readonly design: string;
    readonly pairs: readonly {
      readonly name: string;
      readonly segments: readonly [RecordedSegmentRef, RecordedSegmentRef];
      readonly values: Readonly<Record<string, RecordedValue>> & {
        readonly collinear: Readonly<Record<CollinearCase, number>>;
      };
    }[];
  };
}>('optimize-probes');
const recordings = recordedScenario<{
  readonly runs: readonly RecordedRun[];
  readonly refused: readonly {
    readonly name: string;
    readonly design: string;
    readonly constraints: readonly { readonly segments: readonly RecordedSegmentRef[] }[];
    readonly errors: readonly string[];
  }[];
  readonly handles: readonly {
    readonly design: string;
    readonly strands: readonly {
      readonly group: number;
      readonly tile: number;
      readonly polygonID: number;
      readonly strand: number;
      readonly segments: readonly {
        readonly vertexRange: readonly [number, number];
        /** Control point, or null for an angle, and the stop it is drawn at. */
        readonly handles?: readonly (readonly [number | null, number])[];
        readonly error?: string;
      }[];
    }[];
  }[];
}>('optimize-constraints');

/** 1 part in a million. The absolute part covers values that are 0 but for the noise in canvas coordinates. */
const matches = (actual: number, wanted: RecordedValue): boolean =>
  typeof wanted === 'number' && Math.abs(actual - wanted) <= Math.max(1e-9, 1e-6 * Math.abs(wanted));
function expectValue(actual: number, wanted: RecordedValue, where: string): void {
  if (!matches(actual, wanted)) expect.fail(`${where}: got ${actual}, recorded ${wanted}`);
}

/** Steps that the legacy app allows. */
const NOW_REFUSED = [
  // A Hankin angle of -7.5 degrees, which the slider doesn't offer.
  ['two Hankin angles: some angles leave the motif without strands', '-30,0'],
] as const;
/** Steps after which the picked strands have other numbers. The legacy app goes on with the old ones. */
const RENUMBERED = [
  ['two Hankin angles: some angles leave the motif without strands', '-5,3'],
  ['two Hankin angles: some angles leave the motif without strands', '-22,0'],
  ['two Hankin angles: some angles leave the motif without strands', '-22.5,-22.5'],
] as const;

describe('totals around the start', () => {
  test.each(probes.totals)('$design: $name', (set) => {
    const legacy = new LegacyDesign(corpusText(set.design));
    const picked = set.constraints.map((constraint) => legacy.constraint(constraint, 'picked'));
    picked.forEach((constraint, i) => {
      const value = unwrap(constraintValue(legacy.design, constraint));
      expectValue(value, defined(set.loaded.values[i], 'value'), `loaded ${i}`);
    });
    const searched = set.constraints.map((constraint) => legacy.constraint(constraint, 'searched'));
    const objective = unwrap(createObjective(legacy.design, searched));
    expect(objective.variables).toEqual(set.variables.map((variable) => legacy.variable(variable)));
    objective.start.forEach((x, i) => {
      expectValue(x, defined(set.start.vector[i], 'start'), `start ${i}`);
    });

    const listed = (list: readonly (readonly [name: string, offset: string])[], { offset }: RecordedProbe) =>
      list.some(([name, at]) => name === set.name && at === offset.join());
    const varied = new Set(objective.variables.map(({ def }) => def));
    /** What is different from the recording at one place, or null. */
    const mismatch = (probe: RecordedProbe, vector: Vector): string | null => {
      const changed = designAt(legacy.design, objective.variables, vector);
      const total = legacyTotal(legacy.design, changed, varied, searched);
      // The legacy app throws when a Hankin motif can't be drawn.
      const wanted = String(probe.total).startsWith('TypeError') ? LEGACY_REFUSED : probe.total;
      if (!matches(total, wanted)) return `total: got ${total}, recorded ${wanted}`;
      if (wanted === LEGACY_REFUSED) return null;
      for (const [i, constraint] of searched.entries()) {
        const value = unwrap(constraintValue(changed, constraint));
        const wanted = defined(probe.values?.[i], 'value');
        if (!matches(value, wanted)) return `constraint ${i}: got ${value}, recorded ${wanted}`;
      }
      let difference = 0;
      for (const { polygonID, force } of defined(probe.repulsion, 'repulsion')) {
        const def = defOf(changed, legacy.def(polygonID).id);
        const mine = crowding(def) + legacyEdgePenalty(def);
        if (!matches(mine, force)) return `repulsion of ${polygonID}: got ${mine}, recorded ${force}`;
        difference += penaltyOfDrawnCorners(def) - legacyEdgePenalty(def);
      }
      const result = objective.resultAt(vector);
      if (!result) return null;
      const renumbered = JSON.stringify(result.constraints) !== JSON.stringify(searched);
      if (renumbered !== listed(RENUMBERED, probe))
        return `the strands were ${renumbered ? '' : 'not '}renumbered`;
      // Otherwise only the penalty for leaving the tile is different.
      const now = objective.scoreAt(vector).total;
      const expected = legacyTotal(legacy.design, changed, varied, result.constraints) + difference;
      const same = Math.abs(now - expected) <= Math.max(1e-3, 1e-5 * expected);
      return same ? null : `total: got ${now}, expected ${expected}`;
    };
    for (const probe of [set.start, ...set.probes]) {
      const vector = objective.start.map((x, i) => x + (probe.offset[i] ?? 0));
      const refused = typeof probe.total === 'string' || probe.total === LEGACY_REFUSED;
      const nowRefused = listed(NOW_REFUSED, probe);
      if (refused && nowRefused) expect.fail(`${probe.offset} was refused before`);
      expect(objective.scoreAt(vector).total === REFUSED, probe.offset.join()).toBe(refused || nowRefused);
      const problems = roundings(legacy.design, objective, vector).map((rounding) =>
        mismatch(probe, rounding),
      );
      if (!problems.includes(null)) expect.fail(`${JSON.stringify(probe.offset)}: ${problems[0]}`);
    }
  });
});

test('a result has only the motifs that are not as they were', () => {
  const set = defined(
    probes.totals.find(({ name }) => name.startsWith('two Hankin angles')),
    'two angles',
  );
  const legacy = new LegacyDesign(corpusText(set.design));
  const constraints = set.constraints.map((constraint) => legacy.constraint(constraint, 'picked'));
  const { variables, start, resultAt } = unwrap(createObjective(legacy.design, constraints));
  const [first, second] = variables.map(({ def }) => def);
  expect(first).not.toBe(second);
  const changedAt = (...offset: Vector) =>
    resultAt(start.map((x, i) => x + (offset[i] ?? 0)))?.motifs.map(({ def }) => def);
  expect(changedAt(0, 0)).toEqual([]);
  expect(changedAt(-1, 0)).toEqual([first]);
  expect(changedAt(0, -1)).toEqual([second]);
  expect(changedAt(-1, -1)).toEqual([first, second]);
});

/**
 * Control points are rounded to 6 decimals of an edge before they are drawn. In Dendrite some lie exactly
 * between two such numbers, so noise in the 16th digit decides. There the recording has to match one of the
 * two roundings, which these places a hair's breadth apart give.
 */
function roundings(design: Design, { variables }: Objective, vector: Vector): readonly Vector[] {
  const changed = designAt(design, variables, vector);
  const onATie = variables.some(({ def }) => {
    const { motif } = defOf(changed, def);
    return (
      motif.kind === 'custom' &&
      motif.templates.some(({ controlPoints }) =>
        controlPoints.some(({ x, y }) => [x, y].some((c) => Math.abs(((c * 1e6) % 1) ** 2 - 0.25) < 1e-6)),
      )
    );
  });
  if (!onATie) return [vector];
  return vector.reduce<readonly Vector[]>(
    (all, x) => all.flatMap((before) => [-1e-8, 1e-8].map((nudge) => [...before, x + nudge])),
    [[]],
  );
}

describe('every kind of constraint on two segments that', () => {
  const legacy = new LegacyDesign(corpusText(probes.evaluate.design));
  const { design } = legacy;

  test.each(probes.evaluate.pairs)('$name', ({ segments: recorded, values }) => {
    const [a, b] = [legacy.picked(recorded[0]), legacy.picked(recorded[1])];
    const both = { segments: [a, b], weight: 1, vary: [] } as const;
    const one = { segments: [a], weight: 1, vary: [] } as const;
    const check = (type: string, constraint: Constraint, forParallel?: number) => {
      const value = constraintValue(design, constraint);
      const wanted = defined(values[type], type);
      // The legacy app scores 10^10 if the segments don't cross, and throws if they share an end.
      if (wanted === 1e10 || String(wanted).startsWith('TypeError')) {
        expect(value).toEqual({ ok: false, error: { kind: 'cannotBisect' } });
      } else if (wanted === 'NaN') {
        // In the legacy app the last digit of the cosine decides between NaN and the right value.
        expect(unwrap(value)).toBeCloseTo(defined(forParallel, 'value for parallel segments'), 5);
      } else {
        expectValue(unwrap(value), wanted, type);
      }
    };
    check('parallel', { ...both, kind: 'parallel' }, 0);
    check('perpendicular', { ...both, kind: 'perpendicular' }, 90);
    check('equalLength', { ...both, kind: 'equalLength' });
    check('bisect', { ...both, kind: 'bisect' });
    check('specificAngle', { ...both, kind: 'angleOf', target: 60 }, 60);
    check('lengthRatio', { ...both, kind: 'lengthRatio', target: 1.5 });
    check('lengthDiff', { ...both, kind: 'lengthDifference', target: 5 });
    check('specificGradient', { ...one, kind: 'gradientOf', target: 30 });
    check('specificLength', { ...one, kind: 'lengthOf', target: 20 });

    const angle = unwrap(originalOf(design, { ...both, kind: 'keepAngle' }));
    check('constantAngle', { ...both, kind: 'keepAngle', original: angle }, 0);
    for (const [type, kind] of [
      ['constantGradient', 'keepGradient'],
      ['constantLength', 'keepLength'],
    ] as const) {
      check(type, { ...one, kind, original: unwrap(originalOf(design, { ...one, kind })) });
    }

    // The recorder could fix a handle on one segment and vary the same handle on the other. A constraint
    // can't, as in the legacy dialog, so those cases are only checked on the formula.
    const [first, second] = [a, b].map((s) => unwrap(locate(asDesigned(indexDesign(design)), s)).ends);
    const [varyA, varyB] = [a, b].map((s) => unwrap(handlesOf(design, s)).map(({ variable }) => variable));
    const handlesA = defined(varyA, 'handles');
    const handlesB = defined(varyB, 'handles');
    const apart = !handlesA.some((h) => handlesB.some((other) => sameVariable(h, other)));
    for (const [name, target, vary, possible] of [
      ['firstFixed', 'first', handlesB, apart],
      ['secondFixed', 'second', handlesA, apart],
      ['bothVaried', 'midpoints', [...handlesA, ...handlesB], true],
    ] as const) {
      const wanted = values.collinear[name];
      expectValue(collinearity(defined(first, 'ends'), defined(second, 'ends'), target), wanted, name);
      if (possible) {
        expectValue(unwrap(constraintValue(design, { ...both, kind: 'collinear', vary })), wanted, name);
      }
    }
  });
});

test('default weights', () => {
  const recorded = [...recordings.runs, ...probes.totals]
    .filter(({ name }) => !name.includes('with weights'))
    .flatMap(({ design, constraints }) => {
      const legacy = new LegacyDesign(corpusText(design));
      return constraints.map((c) => ({ weight: c.weight, kind: legacy.constraint(c, 'picked').kind }));
    });
  const kinds = new Set(recorded.map(({ kind }) => kind));
  expect([...kinds].sort()).toEqual(Object.keys(DEFAULT_WEIGHTS).sort());
  for (const { kind, weight } of recorded) expectSame(DEFAULT_WEIGHTS[kind], weight, kind);
});

describe('handles', () => {
  test.each(recordings.handles)(
    'on every segment of some strands of $design',
    ({ design: name, strands }) => {
      const legacy = new LegacyDesign(corpusText(name));
      const index = indexDesign(legacy.design);
      const { palette } = recordedDesign(name);
      for (const { segments, ...address } of strands) {
        const { stored } = defined(
          palette.find(({ polygonID }) => polygonID === address.polygonID),
          'recorded tile',
        );
        const stops = defined(stored[address.strand], 'recorded strand').stops;
        for (const { vertexRange, handles, error } of segments) {
          const segment = legacy.picked({ ...address, vertexRange });
          const toCanvas = index.toCanvas(index.tile(segment.strand.tile));
          const where = `${address.polygonID}.${address.strand} ${vertexRange.join('-')}`;
          const offered = unwrap(handlesOf(legacy.design, segment));
          if (error) {
            // A straight strand between two crossings has no corner. The legacy app throws, although its angle
            // can be varied.
            expect(offered.map(({ variable }) => variable.kind)).toEqual(['motifAngle']);
            continue;
          }
          const wanted = defined(handles, 'handles');
          expectSame(offered.length, wanted.length, `${where} handles`);
          wanted.forEach(([point, stop], i) => {
            const { variable, at } = defined(offered[i], 'handle');
            expectSame(variable.kind === 'controlPoint' ? variable.point : null, point, `${where} point`);
            const [x, y] = defined(stops[stop], 'stop');
            const drawn = apply(toCanvas, { x, y });
            expectPoint(at, [drawn.x, drawn.y], 1e-4, where);
          });
        }
      }
    },
  );

  test('on the segments of all recorded constraints', () => {
    for (const { design, constraints } of [...recordings.runs, ...probes.totals]) {
      const legacy = new LegacyDesign(corpusText(design));
      for (const recorded of constraints.flatMap(({ segments }) => segments)) {
        const offered = unwrap(handlesOf(legacy.design, legacy.picked(recorded)));
        expect(offered.map(({ variable }) => variable)).toEqual(
          recorded.patternHandles.map((handle) => legacy.variable(handle)),
        );
      }
    }
  });

  test('are exactly the control points that move the straight piece they are offered for', () => {
    let pieces = 0;
    for (const name of DESIGNS) {
      const { design } = openCorpus(name);
      const tiles = allTiles(design);
      for (const def of design.palette) {
        const tile = tiles.find((placed) => placed.def === def.id);
        if (!tile || !isDrawn(def) || def.motif.kind !== 'custom') continue;
        const strands = strandStops(def);
        def.motif.templates.forEach((template, t) => {
          const s = strands.findIndex((strand) => strand.template === t);
          const stops = strands[s]?.stops ?? [];
          const moved = template.controlPoints.map((_, point) => {
            const variable = { kind: 'controlPoint', def: def.id, template: t, point } as const;
            const [x = 0, y = 0] = defined(readVariable(def, variable), 'control point');
            // Two directions, because moving the last point of mirrorExtend along its ray changes nothing.
            return [
              [x + 0.013, y + 0.007],
              [x - 0.009, y + 0.017],
            ].map((to) => defined(strandStops(writeVariable(def, variable, to))[s], 'strand').stops);
          });
          const corners = [...stops.keys()].filter(
            (i) => i === 0 || i === stops.length - 1 || !stops[i]?.crossing,
          );
          corners.slice(1).forEach((to, i) => {
            const from = defined(corners[i], 'corner');
            const segment = { strand: { tile: tile.id, strand: strandIndex(s) }, from, to };
            const offered = unwrap(handlesOf(design, segment)).map(({ variable }) =>
              variable.kind === 'controlPoint' ? variable.point : -1,
            );
            const movers = [...moved.keys()].filter((point) =>
              defined(moved[point], 'moved strands').some((changed) =>
                [from, to].some((stop) => {
                  const [now, before] = [changed[stop]?.point, stops[stop]?.point];
                  return !now || !before || Math.hypot(now.x - before.x, now.y - before.y) > 1e-3;
                }),
              ),
            );
            expect([...new Set(offered)].sort(), `${name} ${def.id} template ${t}`).toEqual(movers);
            pieces += 1;
          });
        });
      }
    }
    expect(pieces).toBeGreaterThan(300);
  });

  test('are right on a mirrored strand whose halves lie on one line, so that they meet without a corner', () => {
    // The second control point is straight ahead of the first, towards the other half.
    const def: TileDef = {
      id: tileDefId('square'),
      shape: { kind: 'regular', sides: 4 },
      motif: {
        kind: 'custom',
        templates: [
          {
            edges: { kind: 'every', interval: 4, start: 0, span: 2 },
            startOffset: 0,
            endOffset: 0,
            symmetry: 'mirrorExtend',
            controlPoints: [
              { x: 0.2, y: 0.2 },
              { x: 0.2, y: 0.4 },
            ],
          },
        ],
      },
    };
    const { design, tile } = withOneTile(def);
    expect(strandStops(def)[0]?.stops.length).toBe(4);
    const offered = [0, 1, 2].map((from) => {
      const segment = { strand: { tile, strand: strandIndex(0) }, from, to: from + 1 };
      return unwrap(handlesOf(design, segment)).map(
        ({ variable }) => variable.kind === 'controlPoint' && variable.point,
      );
    });
    expect(offered).toEqual([[0], [0, 0], [0]]);
  });
});

describe('constraints that cannot be measured', () => {
  const example = new LegacyDesign(corpusText('extra/optimize_example'));
  const { design } = example;
  const good = example.picked({ group: 0, tile: 0, strand: 0, vertexRange: [1, 3] });
  const parallelTo = (segment: SegmentRef): Constraint => ({
    kind: 'parallel',
    segments: [good, segment],
    weight: 1,
    vary: [],
  });

  test('segments that are not there', () => {
    const { strand, from, to } = good;
    const missing: readonly SegmentRef[] = [
      { ...good, strand: { ...strand, tile: tileId('gone') } },
      { ...good, strand: { ...strand, strand: strandIndex(999) } },
      { ...good, from: -1 },
      { ...good, to: 999 },
      { ...good, from: to, to: from },
    ];
    for (const segment of missing) {
      const problem = { kind: 'missingSegment', segment };
      expect(constraintValue(design, parallelTo(segment))).toEqual({ ok: false, error: problem });
      expect(handlesOf(design, segment)).toEqual({ ok: false, error: problem });
      expect(optimize(design, [parallelTo(good), parallelTo(segment)])).toEqual({
        ok: false,
        error: { constraint: 1, problem },
      });
    }
  });

  test('a segment around a corner', () => {
    const segment = { ...good, from: 0 };
    expect(constraintValue(design, parallelTo(segment))).toEqual({
      ok: false,
      error: { kind: 'bentSegment', segment },
    });
  });

  test('strands of an inferred tile, whether or not they are there', () => {
    const { design: inferred } = openCorpus('old/5star_infer_v02');
    const def = defined(
      inferred.palette.find(({ motif }) => motif.kind === 'infer'),
      'inferred tile',
    );
    const alone = mustRun(inferred, { kind: 'placeTile', def: def.id, at: identity() }, idSource('new'));
    const tiles = allTiles(alone).filter((placed) => placed.def === def.id);
    expect(tiles.map(({ id }) => strandsOn(alone, id).strands.length).toSorted()).toEqual([0, 6, 6, 6, 6, 6]);
    for (const { id } of tiles) {
      for (const strand of [0, 99]) {
        const segment = { strand: { tile: id, strand: strandIndex(strand) }, from: 0, to: 1 };
        expect(handlesOf(alone, segment)).toEqual({ ok: false, error: { kind: 'notFromMotif', segment } });
      }
    }
  });

  test('a variable that the motif does not have', () => {
    const def = example.def(24).id;
    for (const variable of [
      { kind: 'motifAngle', def },
      { kind: 'controlPoint', def, template: 0, point: 99 },
      { kind: 'controlPoint', def: tileDefId('gone'), template: 0, point: 0 },
    ] as const) {
      expect(optimize(design, [{ ...parallelTo(good), vary: [variable] }])).toEqual({
        ok: false,
        error: { constraint: 0, problem: { kind: 'missingVariable', variable } },
      });
    }
  });

  test('bisect on segments that share an end, which the legacy app throws on', () => {
    const recorded = defined(
      recordings.refused.find(({ name }) => name.startsWith('bisect')),
      'recording',
    );
    expect(recorded.errors[0]).toContain('TypeError');
    const [a, b] = defined(recorded.constraints[0], 'constraint').segments.map((s) => example.picked(s));
    const constraint: Constraint = {
      kind: 'bisect',
      segments: [defined(a, 'segment'), defined(b, 'segment')],
      weight: 1,
      vary: [],
    };
    const problem = { kind: 'cannotBisect' };
    expect(constraintValue(design, constraint)).toEqual({ ok: false, error: problem });
    expect(optimize(design, [constraint])).toEqual({ ok: false, error: { constraint: 0, problem } });
  });

  test('bisect on segments that do not cross, before the first try', () => {
    const apart = example.picked({ group: 0, tile: 1, strand: 0, vertexRange: [1, 3] });
    const vary = unwrap(handlesOf(design, good)).map(({ variable }) => variable);
    const bisect: Constraint = { kind: 'bisect', segments: [good, apart], weight: 1, vary };
    const error = { constraint: 1, problem: { kind: 'cannotBisect' } };
    expect(optimizeSteps(design, [parallelTo(apart), bisect]).next()).toEqual({
      done: true,
      value: { ok: false, error },
    });
  });

  test('a target or a weight that is not a number', () => {
    const problem = { kind: 'notANumber' };
    const length = { kind: 'lengthOf', segments: [good], weight: 1, target: 20, vary: [] } as const;
    expect(constraintValue(design, length).ok).toBe(true);
    for (const wrong of [
      { ...length, target: Number.NaN },
      { ...length, target: Number.POSITIVE_INFINITY },
      { ...length, weight: Number.NaN },
      { ...length, weight: Number.POSITIVE_INFINITY },
    ]) {
      expect(constraintValue(design, wrong)).toEqual({ ok: false, error: problem });
      expect(optimize(design, [length, wrong])).toEqual({ ok: false, error: { constraint: 1, problem } });
    }
  });
});

describe('where the group sits', () => {
  const designs = ['starter/hexagons', 'gallery/dendrite', 'gallery/altair', 'extra/optimize_example'].map(
    (name) => openCorpus(name).design,
  );

  const moved = (design: Design, x: number, y: number, turn: number): Design => {
    const motion = compose(translation<'canvas'>(x, y), rotation<'canvas'>(turn));
    return {
      ...design,
      groups: design.groups.map((group) => ({ ...group, toCanvas: compose(motion, group.toCanvas) })),
    };
  };
  const at = fc.tuple(...[0, 1, 2].map(() => fc.double({ min: 0, max: 0.999, noNaN: true })));
  const px = fc.double({ min: -5000, max: 5000, noNaN: true });

  test('only matters for gradients, and only if it turns', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...designs),
        fc.constantFrom(...CONSTRAINT_KINDS),
        at,
        at,
        px,
        px,
        fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }),
        (design, kind, a, b, x, y, angle) => {
          const turn = kind === 'keepGradient' || kind === 'gradientOf' ? 0 : angle;
          const segments = [pickSegment(design, a), pickSegment(design, b)] as const;
          const constraint = makeConstraint(kind, segments, 20);
          const before = constraintValue(design, constraint);
          const after = constraintValue(moved(design, x, y, turn), constraint);
          expect(after.ok).toBe(before.ok);
          if (!before.ok || !after.ok) return;
          // Near 0 the arc cosine turns noise in the 16th digit into 1e-6 degrees.
          expect(Math.abs(after.value - before.value)).toBeLessThan(1e-5);
        },
      ),
      { numRuns: 500, seed: 1 },
    );
  });

  test('a slope up and a slope down have the same gradient', () => {
    const origin = { x: 0, y: 0 };
    expect(gradient([origin, { x: Math.sqrt(3), y: 1 }])).toBeCloseTo(30, 10);
    expect(gradient([origin, { x: Math.sqrt(3), y: -1 }])).toBeCloseTo(30, 10);
  });

  test('parallel segments are 0 degrees apart in every direction', async () => {
    await fc.assert(
      fc.property(px, px, px, px, fc.double({ min: 0.01, max: 100, noNaN: true }), (x, y, dx, dy, k) => {
        fc.pre(Math.hypot(dx, dy) > 1);
        const [from, along] = [
          { x, y },
          { x: dx, y: dy },
        ];
        const longer = { x: dx * k, y: dy * k };
        const angle = angleBetweenLines([from, add(from, along)], [along, add(along, longer)]);
        // Subtracting the ends of a segment leaves some noise in its direction.
        expect(angle).toBeLessThan(1e-4);
      }),
      { numRuns: 500, seed: 1 },
    );
  });

  test('a quarter turn swaps steep and flat gradients', () => {
    for (const design of designs) {
      const segment = pickSegment(design, [0.3, 0.4, 0.5]);
      const constraint: Constraint = {
        kind: 'gradientOf',
        segments: [segment],
        target: 0,
        weight: 1,
        vary: [],
      };
      const before = unwrap(constraintValue(design, constraint));
      const after = unwrap(constraintValue(moved(design, 0, 0, Math.PI / 2), constraint));
      expect(before + after).toBeCloseTo(90, 5);
    }
  });
});
