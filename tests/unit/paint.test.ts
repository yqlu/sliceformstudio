import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, type HexColor, hexColor, stripIndex } from '../../src/core/brand.ts';
import type { ColorGroup } from '../../src/core/model/design.ts';
import { paintStrip } from '../../src/core/trace/paint.ts';
import { recolorStrips, type StripRef } from '../../src/core/trace/recolor.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { mustRun } from '../support/commands.ts';
import { idSource, openExact } from '../support/compare.ts';

// The recorded sessions of the legacy app are in traceColors.test.ts.

const color = (hex: string): HexColor => defined(hexColor(hex), 'color');
const [RED, BLUE, GREEN] = [color('#F44336'), color('#2196F3'), color('#4CAF50')];

const design = openExact('gallery/girih_ii');
const traced = traceDesign(design);
const all = traced.flatMap(({ group, strips }) =>
  strips.map(({ index }): StripRef => ({ group, strip: index })),
);
const strip = (i: number): StripRef => defined(all[i], 'strip');
const colorsOf = (colors: readonly ColorGroup[]) =>
  recolorStrips(colors, traced).map(({ color: { color: hex }, strips }) => [
    hex,
    ...strips.map((it) => it.strip),
  ]);

describe('painting a strip', () => {
  const red = paintStrip(paintStrip([], traced, strip(3), { color: RED }), traced, strip(1), { color: RED });

  test('puts it last in its color, and new colors last', () => {
    expect(colorsOf(red)).toEqual([[RED, 3, 1]]);
    expect(colorsOf(paintStrip(red, traced, strip(0), { color: BLUE }))).toEqual([
      [RED, 3, 1],
      [BLUE, 0],
    ]);
  });

  test('takes it out of its color before, which goes away with its last strip', () => {
    const one = paintStrip(red, traced, strip(3), { color: BLUE });
    expect(colorsOf(one)).toEqual([
      [RED, 1],
      [BLUE, 3],
    ]);
    expect(colorsOf(paintStrip(one, traced, strip(1), { color: BLUE }))).toEqual([[BLUE, 3, 1]]);
    expect(
      paintStrip(paintStrip(red, traced, strip(3), { color: null }), traced, strip(1), { color: null }),
    ).toEqual([]);
  });

  test('returns the same list if nothing changes', () => {
    expect(paintStrip(red, traced, strip(3), { color: RED })).toBe(red);
    expect(paintStrip(red, traced, strip(3), { color: RED, at: 0 })).toBe(red);
    expect(paintStrip(red, traced, strip(5), { color: null })).toBe(red);
    expect(paintStrip(red, traced, { ...strip(0), strip: stripIndex(9999) }, { color: BLUE })).toBe(red);
  });

  test('can give it another place', () => {
    const three = paintStrip(red, traced, strip(7), { color: RED });
    expect(colorsOf(paintStrip(three, traced, strip(7), { color: RED, at: 0 }))).toEqual([[RED, 7, 3, 1]]);
    expect(colorsOf(paintStrip(three, traced, strip(3), { color: RED, at: 1 }))).toEqual([[RED, 1, 3, 7]]);
    const two = paintStrip(three, traced, strip(0), { color: BLUE });
    expect(colorsOf(paintStrip(two, traced, strip(0), { color: RED, at: 1 }))).toEqual([[RED, 3, 0, 1, 7]]);
  });

  test('is a command that the design accepts, and that changes nothing the second time', () => {
    const painted = mustRun(design, { kind: 'setColors', colors: red }, idSource('new'));
    expect(colorsOf(painted.colors)).toEqual([[RED, 3, 1]]);
    expect(mustRun(painted, { kind: 'setColors', colors: [...painted.colors] }, idSource('new'))).toBe(
      painted,
    );
    const settings = { thickness: painted.settings.thickness };
    expect(mustRun(painted, { kind: 'setSettings', settings }, idSource('new'))).toBe(painted);
  });

  test('never leaves a strip in two colors, whatever is painted in which order', async () => {
    const step = fc.record({
      at: fc.nat(all.length - 1),
      color: fc.constantFrom(RED, BLUE, GREEN, null),
      place: fc.option(fc.nat(5), { nil: undefined }),
    });
    await fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 25 }), (steps) => {
        const wanted = new Map<number, HexColor | null>();
        let colors: readonly ColorGroup[] = [];
        for (const { at, color: next, place } of steps) {
          wanted.set(at, next);
          colors = paintStrip(colors, traced, strip(at), {
            color: next,
            ...(place === undefined ? {} : { at: place }),
          });
        }
        const found = recolorStrips(colors, traced).flatMap(({ color: { color: hex }, strips }) =>
          strips.map(
            (ref) => [all.findIndex((it) => it.group === ref.group && it.strip === ref.strip), hex] as const,
          ),
        );
        expect(new Map(found)).toEqual(new Map([...wanted].filter(([, hex]) => hex !== null)));
        expect(found).toHaveLength(new Map(found).size);
        expect(colors.every(({ strips }) => strips.length > 0)).toBe(true);
      }),
      { numRuns: 60, seed: 1 },
    );
  });
});
