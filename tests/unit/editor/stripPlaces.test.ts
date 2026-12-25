import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, type HexColor } from '../../../src/core/brand.ts';
import { paintStrip } from '../../../src/core/trace/paint.ts';
import {
  allPlaces,
  dragIn,
  isSamePlace,
  listedColors,
  placeIn,
  placeOf,
} from '../../../src/editor/strips/places.ts';
import { type ColorOfStrips, stripViewOf } from '../../../src/editor/tracing/stripView.ts';
import { color } from '../../support/colors.ts';
import { openExact } from '../../support/compare.ts';

const [RED, GREEN, BLUE] = [color('#F44336'), color('#4CAF50'), color('#2196F3')];
const empty = openExact('gallery/girih_ii');

/** The first strips have these colors, one after the other. */
function viewWith(...colors: readonly HexColor[]) {
  const { traced, strips } = stripViewOf(empty);
  return stripViewOf({
    ...empty,
    colors: colors.reduce(
      (before, one, i) => paintStrip(before, traced, defined(strips[i], 'strip').ref, { color: one }),
      empty.colors,
    ),
  });
}
const view = viewWith(RED, RED, RED, GREEN, GREEN);
const cards = listedColors(view, BLUE);
const cardAt = (i: number) => defined(cards[i], 'card');
const [red, green, blue, unpainted] = [cardAt(0), cardAt(1), cardAt(2), cardAt(3)];
const keyIn = ({ strips }: ColorOfStrips, i: number) => defined(strips[i], 'strip').key;

describe('the list of colors', () => {
  test('has the brush right before “Not painted” until a strip has its color', () => {
    expect(cards.map(({ color: one, strips }) => [one, strips.length])).toEqual([
      [RED, 3],
      [GREEN, 2],
      [BLUE, 0],
      [null, view.strips.length - 5],
    ]);
    expect(listedColors(view, GREEN)).toBe(view.colors);
    expect(listedColors(view, null)).toBe(view.colors);
  });
});

describe('the place where a strip lands', () => {
  test('is the row under the pointer, but none beyond the last one', () => {
    const own = keyIn(red, 1);
    expect(placeIn(red, own, 0)).toEqual({ color: RED, at: 0 });
    expect(placeIn(red, own, 9)).toEqual({ color: RED, at: 2 });
    expect(placeIn(red, own, -4)).toEqual({ color: RED, at: 0 });
    expect(placeIn(green, own, 9)).toEqual({ color: GREEN, at: 2 });
  });

  test('is the last one in a closed color', () => {
    expect(placeIn(green, keyIn(red, 0), null)).toEqual({ color: GREEN });
    expect(placeIn(blue, keyIn(red, 0), null)).toEqual({ color: BLUE });
  });

  test('can’t be chosen among strips that aren’t painted', () => {
    expect(placeIn(unpainted, keyIn(red, 0), 3)).toEqual({ color: null });
    expect(placeIn(unpainted, keyIn(unpainted, 5), 3)).toEqual({ color: null, at: 5 });
  });
});

describe('going through all places with the arrow keys', () => {
  test('passes every place of an open color, and a closed one once', () => {
    const places = allPlaces(cards, new Set([RED]), keyIn(red, 1));
    expect(places).toEqual([
      { color: RED, at: 0 },
      { color: RED, at: 1 },
      { color: RED, at: 2 },
      { color: GREEN },
      { color: BLUE },
      { color: null },
    ]);
    // One more place than strips if it comes from somewhere else.
    expect(allPlaces(cards, new Set([RED, GREEN]), keyIn(red, 1)).slice(3, 6)).toEqual([
      { color: GREEN, at: 0 },
      { color: GREEN, at: 1 },
      { color: GREEN, at: 2 },
    ]);
  });

  test('always starts at one of them', () => {
    const opened = new Set([RED, null]);
    for (const strip of [keyIn(red, 2), keyIn(unpainted, 0), keyIn(unpainted, 7)]) {
      const now = defined(placeOf(cards, strip), 'place');
      expect(allPlaces(cards, opened, strip).filter((place) => isSamePlace(place, now))).toHaveLength(1);
    }
  });
});

describe('what the cards show while a strip is dragged', () => {
  const strip = keyIn(red, 1);

  test('room for it, counted with its own row, which shows nothing', () => {
    const shown = (at: number) => dragIn(red, true, { strip, to: { color: RED, at } });
    expect([0, 1, 2].map(shown)).toEqual([
      { lifted: strip, landing: 0, isLit: false },
      { lifted: strip, landing: 1, isLit: false },
      { lifted: strip, landing: 3, isLit: false },
    ]);
  });

  test('a mark on a color that shows no rows', () => {
    const to = { color: GREEN };
    expect(dragIn(green, false, { strip, to })).toEqual({
      lifted: null,
      landing: null,
      isLit: true,
    });
    expect(dragIn(red, true, { strip, to })).toEqual({
      lifted: strip,
      landing: null,
      isLit: false,
    });
    expect(dragIn(blue, false, { strip, to })).toBeNull();
  });

  test('its old place if letting go puts it back', () => {
    expect(dragIn(red, true, { strip, to: null })).toEqual({
      lifted: strip,
      landing: 1,
      isLit: false,
    });
    expect(dragIn(green, true, { strip, to: null })).toBeNull();
  });

  test('is what they have afterwards, wherever it goes', () => {
    const { traced } = view;
    const all = [red, green].flatMap(({ strips }) => strips);
    fc.assert(
      fc.property(fc.constantFrom(...all), fc.constantFrom(red, green), fc.nat(4), (moved, card, slot) => {
        const to = placeIn(card, moved.key, slot);
        const drag = defined(dragIn(card, true, { strip: moved.key, to }), 'drag');
        const rows = card.strips.map(({ key }) => key);
        const withLanding = rows
          .toSpliced(defined(drag.landing, 'landing'), 0, 'landing')
          .filter((key) => key !== drag.lifted)
          .map((key) => (key === 'landing' ? moved.key : key));
        const colors = paintStrip(view.design.colors, traced, moved.ref, to);
        const after = stripViewOf({ ...view.design, colors }).colors.find((one) => one.color === card.color);
        expect(after?.strips.map(({ key }) => key)).toEqual(withLanding);
      }),
      { numRuns: 100, seed: 1 },
    );
  });
});
