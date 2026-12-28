// What is lifted in 3D. In Strips, blue is the color to paint with, and here it is this.
import { beforeEach, describe, expect, test } from 'vitest';
import { defined, hexColor } from '../../../src/core/brand.ts';
import { translation } from '../../../src/core/geometry/space.ts';
import { putBack } from '../../../src/editor/actions/paper.ts';
import { editorStore } from '../../../src/editor/store/editorStore.ts';
import { liftColor, liftedIn, liftStrip } from '../../../src/editor/tracing/paperPick.ts';
import { stripViewOf } from '../../../src/editor/tracing/stripView.ts';
import { openExact } from '../../support/compare.ts';

const now = editorStore.getState;
const view = () => stripViewOf(now().design);
const lifted = () => liftedIn(view(), now().paperPick);
const [RED, OTHER] = [hexColor('#F44336'), hexColor('#1A237E')];
const stripsIn = (color: typeof RED) =>
  view()
    .strips.filter((strip) => strip.color === color)
    .map(({ key }) => key);
const keyAt = (i: number) => defined(view().strips[i], 'strip').key;

beforeEach(() => {
  now().open(openExact('gallery/festival_colored'), 'test', { mode: 'paper' });
});

describe('one thing is lifted at a time', () => {
  test('a color with all of its strips, until it is clicked again', () => {
    expect(lifted()).toEqual([]);
    liftColor(RED);
    expect(lifted().length).toBeGreaterThan(1);
    expect([...lifted()].sort()).toEqual([...stripsIn(RED)].sort());
    liftColor(RED);
    expect(now().paperPick).toBeNull();
  });

  test('or a strip, instead of the color', () => {
    liftColor(RED);
    const [first, second] = [keyAt(0), keyAt(1)];
    liftStrip(first);
    expect(lifted()).toEqual([first]);
    liftStrip(second);
    expect(lifted()).toEqual([second]);
    liftStrip(second);
    expect(lifted()).toEqual([]);
  });

  test('the arrow keys never put it back', () => {
    liftStrip(keyAt(0), false);
    liftStrip(keyAt(0), false);
    expect(lifted()).toEqual([keyAt(0)]);
  });

  test('Escape puts it back, and is free for something else if there is nothing', () => {
    expect(putBack.isEnabled?.(now())).toBe(false);
    liftColor(RED);
    expect(putBack.isEnabled?.(now())).toBe(true);
    putBack.run();
    expect(lifted()).toEqual([]);
  });

  test('a color without strips lifts nothing', () => {
    liftColor(OTHER);
    expect(lifted()).toEqual([]);
  });
});

test('it and the color to paint with have nothing to do with each other', () => {
  const { brush } = now();
  liftColor(hexColor('#FFEB3B'));
  expect(now().brush).toBe(brush);
  now().setMode('strips');
  now().setBrush(OTHER);
  now().setMode('tiles');
  now().setMode('paper');
  expect(now().paperPick).toEqual({ kind: 'color', color: '#FFEB3B' });
  expect(now().brush).toBe(OTHER);
});

test('another design begins with nothing lifted', () => {
  liftColor(RED);
  now().open(openExact('gallery/festival_colored'), 'other', { mode: 'paper' });
  expect(now().paperPick).toBeNull();
});

test('a strip goes back when the tiles change, because its number can be that of another one, and undo lifts it again', () => {
  const strip = keyAt(3);
  liftStrip(strip);
  // A color isn't about tiles.
  now().run({ kind: 'setSettings', settings: { extension: 0.5 } });
  expect(lifted()).toEqual([strip]);
  const { id: def } = defined(now().design.palette[0], 'tile');
  now().run({ kind: 'placeTile', def, at: translation(5000, 0) });
  expect(lifted()).toEqual([]);
  now().undo();
  expect(lifted()).toEqual([strip]);
});
