import * as fc from 'fast-check';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { assertNever, defined, degrees } from '../../../src/core/brand.ts';
import type { Design } from '../../../src/core/model/design.ts';
import { allTiles, indexDesign } from '../../../src/core/model/designIndex.ts';
import { isDrawn, type Motif } from '../../../src/core/model/tile.ts';
import { adjustSteps, type Task } from '../../../src/core/optimize/adjust.ts';
import type { SegmentRef, Wish } from '../../../src/core/optimize/constraint.ts';
import { linesOf } from '../../../src/core/optimize/lines.ts';
import { FOR_ONE_LINE, FOR_TWO_LINES, offerFor } from '../../../src/core/optimize/offers.ts';
import {
  lineIn,
  offBy,
  pickedIn,
  pointsOn,
  type Relation,
  wishesIn,
} from '../../../src/core/optimize/relation.ts';
import {
  addRelation,
  changeRelation,
  choosePoint,
  clearList,
  removeRelation,
} from '../../../src/editor/adjusting/list.ts';
import { hasWeights, outcomeOf } from '../../../src/editor/adjusting/outcome.ts';
import { pickLine, setPickedEnd } from '../../../src/editor/adjusting/pick.ts';
import { rolesOf } from '../../../src/editor/adjusting/roles.ts';
import { isRunning, type Start, startRun, stopRun } from '../../../src/editor/adjusting/run.ts';
import { isLineIn, spotsOf } from '../../../src/editor/adjusting/spots.ts';
import { createEditorStore, type EditorStore } from '../../../src/editor/store/createEditorStore.ts';
import { hasUnsavedChanges, linePickOf } from '../../../src/editor/store/editorState.ts';
import { offText, STOPPED_ON_LEAVING } from '../../../src/editor/text/relations.ts';
import { idSource, openCorpus } from '../../support/compare.ts';
import { LegacyDesign, type RecordedRun, unwrap } from '../../support/optimize.ts';
import { corpusText, recordedScenario } from '../../support/recordings.ts';

const video = recordedScenario<{
  readonly design: string;
  readonly runs: readonly Omit<RecordedRun, 'name' | 'design'>[];
}>('optimize-video');
const LEGACY = new LegacyDesign(corpusText(video.design));
/** In one line, an angle of 60 degrees, and parallel. Together they can be met. */
const WISHES = [0, 1].flatMap((at) => {
  const { design, relations } = LEGACY.task(defined(video.runs[at], 'run').constraints);
  return wishesIn(design, relations).map(({ wish }) => wish);
});

/** Does all the work before it returns. */
const atOnce: Start = (task, { onTries, onResult }) => {
  const steps = adjustSteps(task);
  let step = steps.next();
  for (; !step.done; step = steps.next()) onTries(1);
  onResult(step.value);
  return () => {};
};
/** Works when it is told to. */
function later() {
  const started: { task: Task; finish: () => void; isStopped: boolean }[] = [];
  const start: Start = (task, listener) => {
    const run = {
      task,
      isStopped: false,
      finish: () => void atOnce(task, listener),
    };
    started.push(run);
    return () => {
      run.isStopped = true;
    };
  };
  return { start, started };
}

const editor = (design: Design = LEGACY.design) => {
  const store = createEditorStore(idSource('new'));
  store.getState().open(design, 'test');
  store.getState().setMode('adjust');
  return { store, now: store.getState, pick: () => linePickOf(store.getState()) };
};
/** As if someone had picked the lines and then the relation. */
function addWish(store: EditorStore, wish: Wish<SegmentRef>): number {
  const index = indexDesign(store.getState().design);
  return addRelation(
    store,
    wish,
    wish.segments.map((segment) => defined(pickedIn(index, segment), 'line')),
  );
}
const add = (store: EditorStore, at: number): number => addWish(store, defined(WISHES[at], 'wish'));
const rowOff = (design: Design, relation: Relation): number => {
  const { wish } = defined(wishesIn(design, [relation])[0], 'wish');
  return unwrap(offBy(design, wish));
};
const motifs = ({ palette }: Design) => palette.map(({ motif }) => motif);
const lines = (design: Design): readonly SegmentRef[] => {
  const tile = defined(allTiles(indexDesign(design))[0], 'tile');
  if (!isDrawn(tile.def)) throw new Error('A tile with a motif was expected');
  return linesOf(tile.def).map(({ strand, from, to }) => ({ strand: { tile: tile.id, strand }, from, to }));
};

afterEach(() => stopRun());

describe('picking lines', () => {
  const [a, b, c] = lines(LEGACY.design).filter((line) => line.to - line.from > 1);
  const picked = (pick: ReturnType<typeof linePickOf>) => pick.picked.map(({ segment }) => segment);

  test('the first stays, the second follows, and a third one takes the place of the second', () => {
    if (!a || !b || !c) throw new Error('Too few lines');
    const { store, pick } = editor();
    pickLine(store, a);
    pickLine(store, b);
    expect(picked(pick())).toEqual([a, b]);
    pickLine(store, c);
    expect(picked(pick())).toEqual([a, c]);
    pickLine(store, a);
    expect(picked(pick())).toEqual([c]);
    pickLine(store, c);
    expect(picked(pick())).toEqual([]);
  });

  test('a shorter part is still the same line, so another click lets go of it', () => {
    if (!a) throw new Error('Too few lines');
    const { store, pick } = editor();
    pickLine(store, a);
    setPickedEnd(store, 0, 'to', a.from + 1);
    expect(picked(pick())).toEqual([{ ...a, to: a.from + 1 }]);
    pickLine(store, a);
    expect(picked(pick())).toEqual([]);
  });

  test('points are there once two lines are picked: hollow on the first, filled on the second', () => {
    const { store, now, pick } = editor();
    const { segments } = defined(WISHES[0], 'wish');
    const [first, second] = segments;
    if (!first || !second) throw new Error('Two lines were expected');
    pickLine(store, first);
    const points = () => spotsOf(now().design, now().adjusting, pick()).filter(({ point }) => point !== null);
    expect(points()).toEqual([]);
    pickLine(store, second);
    expect(points().map(({ line, point }) => [line, point?.mayMove])).toEqual([
      [0, false],
      [1, true],
    ]);
  });
});

describe('the list', () => {
  test('is neither an undo step nor something to save, and nothing moves by it', () => {
    const { store, now, pick } = editor();
    const id = add(store, 0);
    expect(pick().picked).toEqual([]);
    changeRelation(store, id, { weight: 3 });
    choosePoint(
      store,
      defined(pointsOn(now().design, defined(WISHES[0]?.segments[0], 'line'))[0], 'point'),
      true,
    );
    removeRelation(store, id);
    expect(now().design).toBe(LEGACY.design);
    expect(now().past).toEqual([]);
    expect(hasUnsavedChanges(now())).toBe(false);
  });

  test('stays while the design is open, whatever is on the screen, and goes with it', () => {
    const { store, now } = editor();
    add(store, 0);
    now().setMode('strips');
    now().setMode('tiles');
    now().setMode('adjust');
    expect(now().adjusting.relations).toHaveLength(1);
    now().open(LEGACY.design, 'the same again');
    expect(now().adjusting).toEqual({ relations: [], choices: [], runs: [] });
  });

  test('can be brought back after it was cleared, unless another design was opened', () => {
    const { store, now } = editor();
    add(store, 0);
    add(store, 1);
    const { relations } = now().adjusting;
    clearList(store);
    expect(now().adjusting.relations).toEqual([]);
    const third = add(store, 2);
    now().notice?.action?.run();
    expect(now().adjusting.relations.slice(0, 2)).toEqual(relations);
    expect(now().adjusting.relations[2]?.id).toBe(third);
    clearList(store);
    const { notice } = now();
    now().open(LEGACY.design, 'other');
    notice?.action?.run();
    expect(now().adjusting.relations).toEqual([]);
  });

  test('offers to bring back a single relation too, in its old place and with its points', () => {
    const { store, now } = editor();
    const [first, second, third] = [add(store, 0), add(store, 1), add(store, 2)];
    const point = defined(pointsOn(now().design, defined(WISHES[1]?.segments[0], 'line'))[0], 'point');
    choosePoint(store, point, false);
    const { choices } = now().adjusting;
    removeRelation(store, second);
    const ids = () => now().adjusting.relations.map(({ id }) => id);
    expect(ids()).toEqual([first, third]);
    // What happens to the others in the meantime stays.
    changeRelation(store, third, { weight: 3 });
    const fourth = add(store, 0);
    now().notice?.action?.run();
    expect(ids()).toEqual([first, second, third, fourth]);
    expect(now().adjusting.relations[2]?.weight).toBe(3);
    expect(now().adjusting.choices).toEqual(choices);
  });

  test('forgets what a point may do once its lines are neither picked nor in the list', () => {
    const { store, now, pick } = editor();
    const { segments } = defined(WISHES[0], 'wish');
    const pickBoth = () => {
      for (const line of segments) pickLine(store, line);
    };
    const moving = () =>
      spotsOf(now().design, now().adjusting, pick()).flatMap(({ point }) => (point ? [point.mayMove] : []));
    pickBoth();
    const usual = moving();
    const change = () => {
      for (const { point } of spotsOf(now().design, now().adjusting, pick()))
        if (point) choosePoint(store, point.variable, !point.mayMove);
      expect(moving()).not.toEqual(usual);
    };
    change();
    now().pickLines({ picked: [], open: null, at: null });
    pickBoth();
    expect(moving()).toEqual(usual);
    // With a relation, it lasts as long as that.
    change();
    const id = add(store, 0);
    now().pickLines({ picked: [], open: id, at: null });
    expect(moving()).not.toEqual(usual);
    removeRelation(store, id);
    pickBoth();
    expect(moving()).toEqual(usual);
  });

  test('says how each line of a relation is treated', () => {
    const { store, now } = editor();
    add(store, 0);
    const [relation] = now().adjusting.relations;
    const roles = () => rolesOf(now().design, now().adjusting, defined(relation, 'relation'));
    expect(roles().map((role) => role.split(', ')[1])).toEqual(['stays', 'follows']);
    const [first] = pointsOn(now().design, defined(WISHES[0]?.segments[0], 'line'));
    choosePoint(store, defined(first, 'point'), true);
    expect(roles().map((role) => role.split(', ')[1])).toEqual(['may move', 'follows']);
  });
});

describe('a run', () => {
  test('is one undo step, and undo and redo say again what came out', () => {
    const { store, now } = editor();
    for (const at of [0, 1, 2]) add(store, at);
    expect(outcomeOf(now().design, now().adjusting).kind).toBe('waiting');
    startRun(store, atOnce);
    expect(now().past).toEqual([LEGACY.design]);
    expect(outcomeOf(now().design, now().adjusting).kind).toBe('allMet');
    now().undo();
    expect(now().design).toBe(LEGACY.design);
    expect(outcomeOf(now().design, now().adjusting).kind).toBe('waiting');
    now().redo();
    expect(outcomeOf(now().design, now().adjusting).kind).toBe('allMet');
  });

  test('after a change of the list gives the same as if the list had been like that at once', () => {
    const together = editor();
    for (const at of [0, 1, 2]) add(together.store, at);
    startRun(together.store, atOnce);
    const { store, now } = editor();
    for (const at of [0, 1, 2]) {
      add(store, at);
      startRun(store, atOnce);
    }
    expect(motifs(now().design)).toEqual(motifs(together.now().design));
    expect(now().past).toHaveLength(3);
    // Each run by itself can be taken back, and the next one still starts from the same lines.
    now().undo();
    startRun(store, atOnce);
    expect(motifs(now().design)).toEqual(motifs(together.now().design));
  });

  test('keeps what earlier runs did for relations that aren’t in the list any more', () => {
    const { store, now } = editor();
    const { start, started } = later();
    const first = add(store, 0);
    startRun(store, atOnce);
    const one = now().design;
    // Another list, after the first one was taken away relation by relation or all at once.
    for (const empty of [() => removeRelation(store, first), () => clearList(store)]) {
      now().setAdjusting({ relations: now().adjusting.runs[0]?.relations ?? [] });
      empty();
      add(store, 2);
      startRun(store, start);
      expect(started.at(-1)?.task.design).toBe(one);
      stopRun();
      clearList(store);
    }
  });

  test('goes back no further than to runs that something in the list was part of', () => {
    const { store, now } = editor();
    const { start, started } = later();
    const startsFrom = () => {
      startRun(store, start);
      stopRun();
      return started.at(-1)?.task.design;
    };
    const a = add(store, 0);
    startRun(store, atOnce);
    const afterA = now().design;
    const b = add(store, 1);
    startRun(store, atOnce);
    const afterBoth = now().design;
    expect(startsFrom()).toBe(LEGACY.design);
    // Another weight or number is still the same relation.
    changeRelation(store, b, { target: 50 });
    expect(startsFrom()).toBe(LEGACY.design);
    removeRelation(store, a);
    expect(startsFrom()).toBe(afterA);
    removeRelation(store, b);
    add(store, 2);
    expect(startsFrom()).toBe(afterBoth);
  });

  test('has its old start again once its relations are brought back', () => {
    const { store, now } = editor();
    const { start, started } = later();
    add(store, 0);
    add(store, 1);
    startRun(store, atOnce);
    clearList(store);
    now().notice?.action?.run();
    startRun(store, start);
    expect(started.at(-1)?.task.design).toBe(LEGACY.design);
  });

  test('begins from the lines as they are after someone has edited tiles or motifs in between', () => {
    const { store, now } = editor();
    const { start, started } = later();
    add(store, 0);
    startRun(store, atOnce);
    const adjusted = now().design;
    // Paint can't move any line.
    now().run({ kind: 'setSettings', settings: { thickness: 9 } });
    startRun(store, start);
    expect(started.at(-1)?.task.design).toBe(LEGACY.design);
    const { id, motif } = defined(adjusted.palette[0], 'definition');
    if (motif.kind !== 'custom') throw new Error('Expected a custom motif');
    const templates = motif.templates.map((template) => ({
      ...template,
      startOffset: template.startOffset + 0.01,
    }));
    now().run({ kind: 'setMotifs', motifs: [{ def: id, motif: { ...motif, templates } }] });
    startRun(store, start);
    expect(started.at(-1)?.task.design).toBe(now().design);
  });

  test('that is stopped changes nothing, also if its result still arrives', () => {
    const { store, now } = editor();
    const { start, started } = later();
    add(store, 0);
    startRun(store, start);
    expect(isRunning()).toBe(true);
    const before = now();
    stopRun();
    expect(isRunning()).toBe(false);
    expect(started[0]?.isStopped).toBe(true);
    expect(now()).toBe(before);
    startRun(store, atOnce);
    expect(outcomeOf(now().design, now().adjusting).kind).toBe('allMet');
  });

  test('ends with whatever changes the design or the list, or leaves the tool', () => {
    const changes: readonly ((store: EditorStore) => void)[] = [
      (store) => add(store, 1),
      (store) =>
        changeRelation(store, defined(store.getState().adjusting.relations[0], 'relation').id, { weight: 2 }),
      (store) => store.getState().run({ kind: 'clearCanvas' }),
      (store) => store.getState().open(LEGACY.design, 'other'),
      (store) => store.getState().setMode('tiles'),
      (store) => store.getState().setMode('strips'),
    ];
    for (const change of changes) {
      const { store, now } = editor();
      const { start, started } = later();
      add(store, 0);
      startRun(store, start);
      change(store);
      expect(started[0]?.isStopped).toBe(true);
      expect(isRunning()).toBe(false);
      const { design } = now();
      expect(now().adjusting.runs).toEqual([]);
      expect(now().design).toBe(design);
    }
  });

  test('says so if someone has left before it was done, because the list is gone from the screen', () => {
    const { store, now } = editor();
    add(store, 0);
    startRun(store, later().start);
    now().setMode('tiles');
    expect(now().notice?.text).toBe(STOPPED_ON_LEAVING);
  });

  test('goes on while the view moves and lines are picked', () => {
    const { store, now } = editor();
    const { start, started } = later();
    add(store, 0);
    startRun(store, start);
    now().setView({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 });
    pickLine(store, defined(lines(LEGACY.design)[0], 'line'));
    expect(isRunning()).toBe(true);
    started[0]?.finish();
    expect(now().past).toHaveLength(1);
  });

  test('that fails says so and changes nothing', () => {
    const { store, now } = editor();
    add(store, 0);
    startRun(store, (_, { onFailure }) => {
      queueMicrotask(onFailure);
      return () => {};
    });
    return vi.waitFor(() => {
      expect(now().notice?.tone).toBe('error');
      expect(isRunning()).toBe(false);
      expect(now().design).toBe(LEGACY.design);
    });
  });
});

test('that a first line had to move once says nothing about the next relation of the same lines', () => {
  const { store, now, pick } = editor();
  const { segments } = defined(WISHES[0], 'wish');
  const [first, second] = segments;
  if (!first || !second) throw new Error('Two lines were expected');
  const id = add(store, 0);
  // As if the second line had not been enough.
  const helped = pointsOn(now().design, first);
  startRun(store, (task, listener) => {
    const steps = adjustSteps(task);
    let step = steps.next();
    while (!step.done) step = steps.next();
    listener.onResult({ ...step.value, firstMoved: [id], helped });
    return () => {};
  });
  const ofFirst = () =>
    spotsOf(now().design, now().adjusting, pick()).flatMap(({ point, line }) =>
      point && line === 0 ? [point.mayMove] : [],
    );
  now().pickLines({ picked: [], open: id, at: null });
  expect(ofFirst()).toEqual([true]);
  removeRelation(store, id);
  pickLine(store, first);
  pickLine(store, second);
  expect(ofFirst()).toEqual([false]);
});

describe('weights', () => {
  test('are only there once relations have turned out to contradict each other', () => {
    const { design } = openCorpus('gallery/dendrite');
    const { store, now } = editor(design);
    const line = defined(lines(design)[0], 'line');
    for (const target of [20, 40]) {
      const offer = offerFor(design, 'lengthOf', [line]);
      if (!('wish' in offer)) throw new Error('It has a length');
      const id = addWish(store, offer.wish);
      changeRelation(store, id, { target });
    }
    expect(hasWeights(now().design, now().adjusting)).toBe(false);
    startRun(store, atOnce);
    expect(outcomeOf(now().design, now().adjusting).kind).toBe('contradiction');
    expect(hasWeights(now().design, now().adjusting)).toBe(true);
    const [first] = now().adjusting.relations;
    changeRelation(store, defined(first, 'relation').id, { weight: 5 });
    startRun(store, atOnce);
    const off = (relation: Relation | undefined) => rowOff(now().design, defined(relation, 'relation'));
    const [a, b] = now().adjusting.relations;
    expect(off(a)).toBeLessThan(0.05);
    expect(off(b)).toBeGreaterThan(19);
  });
});

describe('the text of a row', () => {
  test.each([
    [0.72, null, '0.72 px off'],
    [0.001, 0.72, 'Met, was 0.72 px off'],
    [0.001, 0.002, 'Met'],
    [1.2, 3.45, '3.45 px off → 1.20 px off'],
    [2, 0.01, '2.00 px off, was met'],
    [41.46, 41.458, '41.5 px off, as before'],
    [130.4, null, '130 px off'],
  ])('%d px after %s px', (off, was, text) => {
    expect(offText('collinear', off, was)).toBe(text);
  });

  test('uses the unit of the relation', () => {
    expect(offText('parallel', 8.1, null)).toBe('8.10° off');
    expect(offText('lengthRatio', 0.534, null)).toBe('0.534 off');
  });
});

describe('after a later edit', () => {
  test('a relation says how far off it is then, and undo brings it back', () => {
    const { design } = openCorpus('gallery/girih_ii');
    const { store, now } = editor(design);
    const [a, b] = lines(design);
    if (!a || !b) throw new Error('Too few lines');
    const offer = offerFor(design, 'keepAngle', [a, b]);
    if (!('wish' in offer)) throw new Error('They have an angle');
    addWish(store, offer.wish);
    const relation = defined(now().adjusting.relations[0], 'relation');
    expect(rowOff(now().design, relation)).toBeLessThan(0.01);
    const { def } = indexDesign(design).tile(a.strand.tile);
    if (!('angle' in def.motif)) throw new Error('A motif with an angle was expected');
    now().run({
      kind: 'setMotifs',
      motifs: [{ def: def.id, motif: { ...def.motif, angle: degrees(def.motif.angle + 5) } }],
    });
    expect(rowOff(now().design, relation)).toBeGreaterThan(1);
    now().run({ kind: 'clearCanvas' });
    expect(wishesIn(now().design, [relation])).toEqual([]);
    expect(outcomeOf(now().design, now().adjusting).kind).toBe('nothingLeft');
    now().undo();
    now().undo();
    expect(rowOff(now().design, relation)).toBeLessThan(0.01);
  });
});

test('whatever someone does in between, everything that is shown can be worked out, and undo leads back', () => {
  const designs = [
    'extra/optimize_example',
    'gallery/girih_ii',
    'gallery/festival',
    'old/5star_infer_v02',
  ].map((name) => openCorpus(name).design);
  const number = fc.nat({ max: 10_000 });
  fc.assert(
    fc.property(
      fc.constantFrom(...designs),
      fc.array(fc.tuple(fc.constantFrom(...ACTS), number, number), { minLength: 5, maxLength: 25 }),
      (design, acts) => {
        const { store, now, pick } = editor(design);
        const all = allTiles(indexDesign(design)).flatMap(({ id, def }) =>
          isDrawn(def)
            ? linesOf(def).map(({ strand, from, to }) => ({ strand: { tile: id, strand }, from, to }))
            : [],
        );
        for (const [act, a, b] of acts) {
          const { design: before, past } = now();
          doIt(store, act, a, b, all);
          // What the column and the canvas show.
          const { design: after, adjusting } = now();
          spotsOf(after, adjusting, pick());
          outcomeOf(after, adjusting);
          hasWeights(after, adjusting);
          for (const relation of adjusting.relations) rolesOf(after, adjusting, relation);
          if (act !== 'undo' && act !== 'redo' && after !== before) {
            expect(now().past.length).toBe(past.length + 1);
            now().undo();
            expect(now().design).toBe(before);
            now().redo();
            expect(now().design).toBe(after);
          }
        }
      },
    ),
    { numRuns: 25 },
  );
});

const ACTS = [
  'pick',
  'pick',
  'pick',
  'end',
  'offer',
  'offer',
  'point',
  'run',
  'motif',
  'undo',
  'redo',
  'remove',
] as const;

function doIt(
  store: EditorStore,
  act: (typeof ACTS)[number],
  a: number,
  b: number,
  all: readonly SegmentRef[],
) {
  const { design, adjusting, run, undo, redo, ...state } = store.getState();
  const pick = linePickOf(state);
  const index = indexDesign(design);
  const at = <T>(items: readonly T[], i: number): T | undefined => items[i % Math.max(1, items.length)];
  switch (act) {
    case 'pick': {
      const line = at(all, a);
      // The motif can have other lines by now.
      if (line && isLineIn(index, line)) pickLine(store, line);
      break;
    }
    case 'end': {
      const segment = pick.picked[0] && lineIn(index, pick.picked[0]);
      if (segment && segment.to - segment.from > 1) setPickedEnd(store, 0, 'to', segment.to - 1);
      break;
    }
    case 'offer': {
      const lines = pick.picked.flatMap((line) => lineIn(index, line) ?? []);
      const [first, second] = lines;
      if (!first) break;
      const kinds = second ? FOR_TWO_LINES : FOR_ONE_LINE;
      const kind = defined(at(kinds, a), 'kind').kind;
      const offer = offerFor(design, kind, second ? [first, second] : [first]);
      if ('wish' in offer) addWish(store, offer.wish);
      break;
    }
    case 'point': {
      const spot = at(spotsOf(design, adjusting, pick), a);
      if (spot?.point) choosePoint(store, spot.point.variable, !spot.point.mayMove);
      break;
    }
    case 'run':
      if (adjusting.relations.length > 0) startRun(store, atOnce);
      break;
    case 'motif': {
      const def = defined(at(design.palette, a), 'definition');
      const angle = degrees(20 + (b % 60));
      const motif: Motif =
        'angle' in def.motif ? { ...def.motif, angle } : b % 3 ? def.motif : { kind: 'none' };
      run({ kind: 'setMotifs', motifs: [{ def: def.id, motif }] });
      break;
    }
    case 'undo':
      undo();
      break;
    case 'redo':
      redo();
      break;
    case 'remove': {
      const relation = at(adjusting.relations, a);
      if (relation) removeRelation(store, relation.id);
      break;
    }
    default:
      assertNever(act);
  }
}
