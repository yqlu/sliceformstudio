import { describe, expect, test } from 'vitest';
import { defined } from '../../../src/core/brand.ts';
import { paintStrip } from '../../../src/core/trace/paint.ts';
import { createEditorStore } from '../../../src/editor/store/createEditorStore.ts';
import { Recoloring } from '../../../src/editor/tracing/painting.ts';
import { stripViewOf } from '../../../src/editor/tracing/stripView.ts';
import { color } from '../../support/colors.ts';
import { idSource, openExact } from '../../support/compare.ts';

const [RED, GREEN, BLUE] = [color('#F44336'), color('#4CAF50'), color('#2196F3')];

/** Strips 0 and 1 are red, and strip 2 is green. */
function painted() {
  const store = createEditorStore(idSource('new'));
  const design = openExact('gallery/girih_ii');
  const { traced, strips } = stripViewOf(design);
  const colors = [RED, RED, GREEN].reduce(
    (before, one, i) => paintStrip(before, traced, defined(strips[i], 'strip').ref, { color: one }),
    design.colors,
  );
  store.getState().open({ ...design, colors }, 'painted');
  return store;
}
const countsOf = (store: ReturnType<typeof painted>) =>
  store.getState().design.colors.map(({ color: one, strips }) => [one, strips.length]);

describe('giving the strips of a color another one', () => {
  test('keeps their place in the list and is one undo step', () => {
    const store = painted();
    expect(new Recoloring(store, RED).choose(BLUE)).toBe(false);
    expect(countsOf(store)).toEqual([
      [BLUE, 2],
      [GREEN, 1],
    ]);
    store.getState().undo();
    expect(countsOf(store)).toEqual([
      [RED, 2],
      [GREEN, 1],
    ]);
    expect(store.getState().past).toHaveLength(0);
  });

  test('makes one color of two, but the next choice is only about the first ones', () => {
    const store = painted();
    const recoloring = new Recoloring(store, GREEN);
    expect(recoloring.choose(RED)).toBe(true);
    expect(countsOf(store)).toEqual([[RED, 3]]);
    expect(recoloring.choose(BLUE)).toBe(false);
    expect(countsOf(store)).toEqual([
      [RED, 2],
      [BLUE, 1],
    ]);
  });

  test('can go back to the first color, which the legacy app didn’t notice', () => {
    const store = painted();
    const recoloring = new Recoloring(store, GREEN);
    recoloring.choose(BLUE);
    expect(recoloring.choose(GREEN)).toBe(false);
    expect(countsOf(store)).toEqual([
      [RED, 2],
      [GREEN, 1],
    ]);
    expect(store.getState().past).toHaveLength(2);
  });

  test('takes the brush along, but only if it had that color', () => {
    const store = painted();
    store.getState().setBrush(GREEN);
    const ofGreen = new Recoloring(store, GREEN);
    ofGreen.choose(BLUE);
    expect(store.getState().brush).toBe(BLUE);
    store.getState().setBrush(RED);
    const ofBlue = new Recoloring(store, BLUE);
    ofBlue.choose(RED);
    ofBlue.choose(GREEN);
    expect(store.getState().brush).toBe(RED);
  });

  test('undo and redo take the brush along too, also once nobody is recoloring any more', () => {
    const store = painted();
    const brush = () => store.getState().brush;
    store.getState().setBrush(GREEN);
    const recoloring = new Recoloring(store, GREEN);
    recoloring.choose(BLUE);
    recoloring.choose(RED);
    store.getState().undo();
    expect(brush()).toBe(BLUE);
    store.getState().undo();
    expect(brush()).toBe(GREEN);
    store.getState().redo();
    expect(brush()).toBe(BLUE);
    // Another step in between has nothing to do with it.
    store.getState().run({ kind: 'setSettings', settings: { thickness: 9 } });
    store.getState().undo();
    expect(brush()).toBe(BLUE);
    // The tiles in front aren't a step.
    store.getState().raise(defined(store.getState().design.groups[0], 'group').id);
    store.getState().undo();
    expect(brush()).toBe(GREEN);
  });

  test('several choices can be one step, and then undo goes back to the first color', () => {
    const store = painted();
    store.getState().setBrush(GREEN);
    const recoloring = new Recoloring(store, GREEN);
    const step = Symbol('step');
    for (const one of [RED, BLUE, color('#123456')]) recoloring.choose(one, step);
    expect(store.getState().past).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().brush).toBe(GREEN);
    expect(recoloring.colorIn(store.getState().design)).toBe(GREEN);
    store.getState().redo();
    expect(store.getState().brush).toBe(color('#123456'));
  });

  test('undo leaves a brush alone that someone has taken since', () => {
    const store = painted();
    store.getState().setBrush(GREEN);
    new Recoloring(store, GREEN).choose(BLUE);
    store.getState().setBrush(null);
    store.getState().undo();
    expect(store.getState().brush).toBeNull();
    store.getState().redo();
    expect(store.getState().brush).toBeNull();
  });

  test('knows the color after undo, and that something else has changed the colors', () => {
    const store = painted();
    const recoloring = new Recoloring(store, GREEN);
    const now = () => recoloring.colorIn(store.getState().design);
    recoloring.choose(BLUE);
    recoloring.choose(RED);
    expect(now()).toBe(RED);
    store.getState().undo();
    expect(now()).toBe(BLUE);
    store.getState().undo();
    expect(now()).toBe(GREEN);
    store.getState().run({ kind: 'setColors', colors: [] });
    expect(now()).toBeNull();
  });
});
