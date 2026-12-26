import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { allTiles, indexDesign } from '../../src/core/model/designIndex.ts';
import { isDrawn } from '../../src/core/model/tile.ts';
import { type Adjusted, adjustSteps, type Task, withMotifs } from '../../src/core/optimize/adjust.ts';
import { constraintValue } from '../../src/core/optimize/evaluate.ts';
import { linesOf } from '../../src/core/optimize/lines.ts';
import {
  asConstraint,
  isMet,
  offBy,
  pointsOfWish,
  type Relation,
  wishesIn,
} from '../../src/core/optimize/relation.ts';
import { openCorpus } from '../support/compare.ts';
import { designAt } from '../support/legacyOptimizer.ts';
import { defOf, farthestOutside, LegacyDesign, type RecordedRun, unwrap } from '../support/optimize.ts';
import { corpusText, recordedScenario } from '../support/recordings.ts';

const { runs, constructed } = recordedScenario<{
  readonly runs: readonly RecordedRun[];
  readonly constructed: readonly RecordedRun[];
}>('optimize-constraints');
const video = recordedScenario<{
  readonly design: string;
  readonly runs: readonly Omit<RecordedRun, 'name' | 'design'>[];
}>('optimize-video');

function adjust(task: Task): Adjusted & { readonly tries: number; readonly design: Design } {
  const steps = adjustSteps(task);
  let tries = 0;
  let step = steps.next();
  for (; !step.done; step = steps.next()) tries = step.value;
  return { ...step.value, tries, design: withMotifs(task.design, step.value.motifs) };
}
const offIn = (design: Design, relations: readonly Relation[]): readonly number[] =>
  wishesIn(design, relations).map(({ wish }) => unwrap(offBy(design, wish)));
const allMet = (design: Design, relations: readonly Relation[]): boolean =>
  offIn(design, relations).every((off, i) => isMet(defined(relations[i], 'relation').kind, off));

const find = (start: string): RecordedRun =>
  defined(
    [...runs, ...constructed].find(({ name }) => name.startsWith(start)),
    start,
  );
const open = (run: RecordedRun) => new LegacyDesign(run.slfm ?? corpusText(run.design));

/** The search ends when a round gains less than this, so smaller differences are chance. */
const ROUNDING = 0.001;

describe('a run that was recorded in the old app ends at least as well', () => {
  /** Measured as the old app did, with the points that were chosen there. */
  function expectAsGood(
    design: Design,
    run: Pick<RecordedRun, 'constraints' | 'after' | 'outcome'>,
    legacy: LegacyDesign,
  ) {
    const task = legacy.task(run.constraints, design);
    const result = adjust(task);
    const free = task.choices.filter(({ mayMove }) => mayMove).map(({ variable }) => variable);
    wishesIn(result.design, task.relations).forEach(({ wish }, i) => {
      const wanted = run.after?.each[i];
      if (typeof wanted !== 'number') return;
      const value = unwrap(constraintValue(result.design, asConstraint(wish, free)));
      expect(value, `relation ${i}, recorded ${wanted}`).toBeLessThanOrEqual(wanted + ROUNDING);
    });
    const variables = run.outcome.variables.map((variable) => legacy.variable(variable));
    if (run.outcome.applied) {
      const recorded = designAt(design, variables, run.outcome.applied);
      for (const { def } of variables) {
        expect(farthestOutside(defOf(result.design, def))).toBeLessThan(
          farthestOutside(defOf(recorded, def)) + ROUNDING,
        );
      }
    }
    return result.design;
  }

  test.each([...runs, ...constructed])('$name', (run) => {
    const legacy = open(run);
    expectAsGood(legacy.design, run, legacy);
  });

  test('in the five runs of the video, one after another on the same design', () => {
    const legacy = new LegacyDesign(corpusText(video.design));
    let { design } = legacy;
    for (const run of video.runs) design = expectAsGood(design, run, legacy);
  });
});

/** Three relations that the design of the video can meet together. Its first two are from one recorded run. */
function three(): Task {
  const legacy = new LegacyDesign(corpusText(video.design));
  const [first, second] = video.runs;
  const { design, relations } = legacy.task([
    ...defined(first, 'run').constraints,
    ...defined(second, 'run').constraints,
  ]);
  return { design, relations, choices: [] };
}

describe('a list of relations', () => {
  test('is worked out together, and only the second lines move as long as that is enough', () => {
    const task = three();
    expect(allMet(task.design, task.relations)).toBe(false);
    const { design, firstMoved, isContradiction, broken } = adjust(task);
    expect(allMet(design, task.relations)).toBe(true);
    expect(firstMoved).toEqual([]);
    expect(isContradiction).toBe(false);
    expect(broken).toEqual({ emptied: [], leaving: [] });
  });

  test('gives exactly the same in every order', () => {
    const { design, relations, choices } = three();
    const [a, b, c] = relations;
    const orders = [
      [a, b, c],
      [a, c, b],
      [b, a, c],
      [b, c, a],
      [c, a, b],
      [c, b, a],
    ].map((order) => order.map((relation) => defined(relation, 'relation')));
    const [first, ...others] = orders.map((order) => adjust({ design, relations: order, choices }).motifs);
    expect(first?.length).toBeGreaterThan(0);
    for (const other of others) expect(other).toEqual(first);
  });

  test('with nothing in it, or nothing that isn’t met, changes nothing', () => {
    const task = three();
    expect(adjust({ ...task, relations: [] }).motifs).toEqual([]);
    const { design } = adjust(task);
    expect(adjust({ ...task, design }).motifs).toEqual([]);
  });

  test('leaves out what can’t be measured, and works out the rest', () => {
    const task = three();
    const [first, second] = task.relations;
    if (first?.kind !== 'collinear' || !second) throw new Error('Other relations were expected');
    const neverCross: Relation = { ...first, id: 9, kind: 'bisect' };
    const { design, motifs } = adjust({ ...task, relations: [neverCross, second] });
    expect(motifs.length).toBeGreaterThan(0);
    expect(allMet(design, [second])).toBe(true);
  });
});

describe('the first line of a relation', () => {
  const run = find('parallel, varying a star angle');
  const legacy = open(run);
  const { design, relations } = legacy.task(run.constraints);

  test('moves only if someone lets it, once its points were told to stay', () => {
    const task = three();
    const [collinear] = task.relations;
    const { wish } = defined(wishesIn(task.design, [defined(collinear, 'relation')])[0], 'wish');
    const { following, helping } = pointsOfWish(task.design, wish);
    expect(following.length).toBeGreaterThan(0);
    expect(helping.length).toBeGreaterThan(0);
    const nothing = [...following, ...helping].map((variable) => ({ variable, mayMove: false }));
    expect(adjust({ ...task, relations: [defined(collinear, 'relation')], choices: nothing }).motifs).toEqual(
      [],
    );
  });

  test('moves too if that brings the relation closer, and the result says so', () => {
    const task = three();
    const collinear = defined(task.relations[0], 'relation');
    const { wish } = defined(wishesIn(task.design, [collinear])[0], 'wish');
    const { following } = pointsOfWish(task.design, wish);
    // The second line has to stay, so only the first one is left.
    const choices = following.map((variable) => ({ variable, mayMove: false }));
    const { design: after, firstMoved } = adjust({ ...task, relations: [collinear], choices });
    expect(allMet(after, [collinear])).toBe(true);
    expect(firstMoved).toEqual([collinear.id]);
  });

  test('is the one that follows if the second has no point', () => {
    const { wish } = defined(wishesIn(design, relations)[0], 'wish');
    expect(pointsOfWish(design, wish).following.length).toBeGreaterThan(0);
  });
});

describe('relations that contradict each other', () => {
  const run = find('parallel against perpendicular');
  const { design, relations } = open(run).task(run.constraints);

  test('are told apart from one that just can’t be met', () => {
    expect(adjust({ design, relations, choices: [] }).isContradiction).toBe(true);
    // With the same weight, whatever one of them gains is lost for the other. So nothing moves.
    const equal = relations.map((relation) => ({ ...relation, weight: 1 }));
    expect(adjust({ design, relations: equal, choices: [] })).toMatchObject({
      motifs: [],
      isContradiction: true,
    });
    const alone = find('length of 30 px between two crossings');
    const task = open(alone).task(alone.constraints);
    const result = adjust(task);
    expect(allMet(result.design, task.relations)).toBe(false);
    expect(result.isContradiction).toBe(false);
  });

  test('go by their weights', () => {
    const heavier = (kind: Relation['kind']) =>
      relations.map((relation): Relation => ({ ...relation, weight: relation.kind === kind ? 5 : 1 }));
    for (const kind of ['parallel', 'perpendicular'] as const) {
      const list = heavier(kind);
      const after = offIn(adjust({ design, relations: list, choices: [] }).design, list);
      const at = list.findIndex((relation) => relation.kind === kind);
      expect(after[at]).toBeLessThan(1);
      expect(after[1 - at]).toBeGreaterThan(80);
    }
  });
});

test('an angle of 120 degrees is one of 60', () => {
  const run = find('meet at 60 degrees');
  const { design, relations, choices } = open(run).task(run.constraints);
  const wider = relations.map((relation) =>
    relation.kind === 'angleOf' ? { ...relation, target: 120 } : relation,
  );
  expect(offIn(design, wider)).toEqual(offIn(design, relations));
  expect(adjust({ design, relations: wider, choices }).motifs).toEqual(
    adjust({ design, relations, choices }).motifs,
  );
});

describe('what a run breaks', () => {
  /** A line of the first copy of a tile that should be so long. The others are the first ones of their strands. */
  const lengthOf = (design: Design, at: number, target: number): Relation => {
    const def = defined(design.palette[at], 'definition');
    const tile = defined(
      allTiles(indexDesign(design)).find((placed) => placed.def.id === def.id),
      'tile',
    );
    if (!isDrawn(def)) throw new Error('A tile with a motif was expected');
    const { strand, from, to } = defined(linesOf(def)[0], 'line');
    const segment = { strand: { tile: tile.id, strand }, from, to };
    return { id: 1, kind: 'lengthOf', weight: 1, target, segments: [{ segment, def }] };
  };

  test('are inferred tiles that nothing can continue in any more', () => {
    const { design: drawn } = openCorpus('gallery/girih_ii');
    const inferred = defined(drawn.palette[1], 'definition').id;
    const design = withMotifs(drawn, [{ def: inferred, motif: { kind: 'infer' } }]);
    const copies = allTiles(indexDesign(design)).filter(({ def }) => def.id === inferred);
    const { broken, motifs } = adjust({ design, relations: [lengthOf(design, 0, 60)], choices: [] });
    // It gives them no other motif.
    expect(motifs.map(({ def }) => def)).toEqual([design.palette[0]?.id]);
    expect(broken).toEqual({ emptied: copies.map(({ id }) => id), leaving: [] });
  });

  test('are motifs with strands that lie on other tiles', () => {
    const { design } = openCorpus('gallery/dendrite');
    const { broken } = adjust({ design, relations: [lengthOf(design, 2, 60)], choices: [] });
    expect(broken).toEqual({ emptied: [], leaving: [design.palette[2]?.id] });
  });
});
