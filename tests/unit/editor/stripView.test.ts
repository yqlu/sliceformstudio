import { describe, expect, test } from 'vitest';
import { defined, hexColor } from '../../../src/core/brand.ts';
import { contains } from '../../../src/core/geometry/polygon.ts';
import { apply, invert, type Point } from '../../../src/core/geometry/space.ts';
import { add, distance, scale, subtract } from '../../../src/core/geometry/vector.ts';
import type { Design } from '../../../src/core/model/design.ts';
import { indexDesign } from '../../../src/core/model/designIndex.ts';
import type { CustomTemplate } from '../../../src/core/model/tile.ts';
import { paintStrip } from '../../../src/core/trace/paint.ts';
import { stripAt, stripViewOf } from '../../../src/editor/tracing/stripView.ts';
import { colorName, SWATCHES } from '../../../src/editor/tracing/swatches.ts';
import { mustRun } from '../../support/commands.ts';
import { idSource, openExact } from '../../support/compare.ts';
import { DESIGNS, recordedDesign } from '../../support/recordings.ts';

const RED = defined(hexColor('#F44336'), 'color');

test("a click in a ring doesn't hit the ring, and one in another ring inside of it hits that", () => {
  // Around the corners where tiles meet, each pattern makes a ring that crosses nothing, one inside of the other.
  const design = openExact('starter/squares');
  const ring = (offset: number): CustomTemplate => ({
    edges: { kind: 'every', interval: 1, start: 0, span: 1 },
    startOffset: -offset,
    endOffset: offset,
    symmetry: 'mirrorTruncate',
    controlPoints: [],
  });
  const motifs = design.palette.map(({ id }) => ({
    def: id,
    motif: { kind: 'custom' as const, templates: [ring(0.35), ring(0.15)] },
  }));
  const view = stripViewOf(mustRun(design, { kind: 'setMotifs', motifs }, idSource('new')));
  const rings = view.strips.filter(({ strip }) => strip.closed);
  expect(rings.length).toBeGreaterThan(4);
  const toCanvas = defined(view.design.groups[0], 'group').toCanvas;
  for (const { key, drawn } of rings) {
    const { left, right, top, bottom } = defined(drawn.box ?? undefined, 'box');
    const center = { x: (left + right) / 2, y: (top + bottom) / 2 };
    expect(stripAt(view, apply(toCanvas, center), 0)).toBeNull();
    // Halfway between its outer and its inner border.
    const corners = drawn.outline.map((polygon) => defined(polygon[0], 'corner'));
    const radii = corners.map((corner) => distance(corner, center));
    const t = (Math.min(...radii) + Math.max(...radii)) / 2 / defined(radii[0], 'radius');
    const on = add(center, scale(subtract(defined(corners[0], 'corner'), center), t));
    expect(stripAt(view, apply(toCanvas, on), 0)?.key).toBe(key);
  }
});

describe('what strip view shows', () => {
  const painted = DESIGNS.filter((name) => recordedDesign(name).traced.colors.length > 0);

  test.each(painted)('%s has as many strips of each color as the legacy app showed', (name) => {
    const { colors, groups } = recordedDesign(name).traced;
    const view = stripViewOf(openExact(name));
    expect(view.colors.slice(0, -1).map(({ color, strips }) => [color, strips.length])).toEqual(
      colors.map(({ hex, strips }) => [hex, strips.length]),
    );
    const all = groups.flat().length;
    const count = colors.reduce((sum, { strips }) => sum + strips.length, 0);
    expect(view.colors.at(-1)).toMatchObject({ color: null });
    expect(view.colors.at(-1)?.strips).toHaveLength(all - count);
    expect(view.strips.map(({ number }) => number).toSorted((a, b) => a - b)).toEqual(
      Array.from({ length: all }, (_, i) => i + 1),
    );
  });

  test('is only made again as far as something has changed', () => {
    const newId = idSource('new');
    const design = openExact('gallery/girih_ii');
    const before = stripViewOf(design);
    expect(stripViewOf(design)).toBe(before);
    const { ref } = defined(before.strips[4], 'strip');
    const colors = paintStrip(design.colors, before.traced, ref, { color: RED });
    const after = stripViewOf(mustRun(design, { kind: 'setColors', colors }, newId));
    expect(after.traced).toBe(before.traced);
    expect(after.strips.map(({ drawn }) => drawn)).toEqual(before.strips.map(({ drawn }) => drawn));
    expect(after.strips[0]?.drawn).toBe(before.strips[0]?.drawn);
    expect(after.colors.map(({ color, strips }) => [color, strips.length])).toEqual([
      [RED, 1],
      [null, before.strips.length - 1],
    ]);
    const wider = stripViewOf(mustRun(design, { kind: 'setSettings', settings: { thickness: 7 } }, newId));
    expect(wider.traced).toBe(before.traced);
    expect(wider.strips[0]?.drawn.path).not.toBe(before.strips[0]?.drawn.path);
  });

  test('has the same numbers whichever group lies on top', () => {
    const newId = idSource('');
    const one = openExact('starter/hexagons');
    const [group] = one.groups;
    const two = mustRun(one, { kind: 'copyGroup', group: defined(group, 'group').id }, newId);
    const inFront = mustRun(two, { kind: 'bringToFront', group: defined(two.groups[0], 'group').id }, newId);
    expect(inFront.groups.map(({ id }) => id)).toEqual(two.groups.map(({ id }) => id).toReversed());
    const numbers = (design: Design) =>
      new Map(stripViewOf(design).strips.map(({ key, number }) => [key, number]));
    expect(numbers(inFront)).toEqual(numbers(two));
  });
});

describe('the strip at a place', () => {
  /** From the middle of each tile and some places around it. */
  const places = (design: Design): readonly Point<'canvas'>[] => {
    const index = indexDesign(design);
    return design.groups.flatMap(({ id }) =>
      index
        .tiles(id)
        .flatMap((tile) =>
          Array.from({ length: 12 }, (_, i) =>
            apply(index.toCanvas(tile), { x: 4 * i * Math.cos(i), y: 4 * i * Math.sin(i) }),
          ),
        ),
    );
  };

  test.each(['gallery/festival_colored', 'gallery/rampart', 'old/labyrinth_two_groups'])('%s', (name) => {
    const design = openExact(name);
    const view = stripViewOf(design);
    let hits = 0;
    for (const at of places(design)) {
      const under = view.strips.filter(({ ref, drawn }) => {
        const { toCanvas } = defined(
          design.groups.find(({ id }) => id === ref.group),
          'group',
        );
        return drawn.outline.some((polygon) => contains(polygon, apply(invert(toCanvas), at)));
      });
      expect(stripAt(view, at, 0)).toBe(under.at(-1) ?? null);
      if (under.length > 0) hits++;
      // Someone who doesn't hit any gets the one beside it.
      else if (stripAt(view, at, 3)) expect(stripAt(view, at, 30)).toBe(stripAt(view, at, 3));
    }
    expect(hits).toBeGreaterThan(20);
  });

  test('is none far away from all of them', () => {
    const view = stripViewOf(openExact('gallery/festival'));
    expect(stripAt(view, { x: 1e5, y: 1e5 }, 12)).toBeNull();
  });
});

test('colors have the names of the legacy app, and others are called by their code', () => {
  expect(SWATCHES.flat()).toHaveLength(95);
  expect(colorName(RED)).toBe('Red');
  expect(colorName(defined(hexColor('#1a237e'), 'color'))).toBe('Indigo 900');
  expect(colorName(defined(hexColor('#12ab9f'), 'color'))).toBe('#12AB9F');
  expect(colorName(null)).toBe('Not painted');
});
