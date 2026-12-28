// How the light looks is a matter of taste. These are the things about it that are right or wrong.
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { groupId, stripIndex } from '../../src/core/brand.ts';
import { type Lamp, PaperLight, type Rgb, type Shine } from '../../src/core/paper/paperLight.ts';
import { PaperModel, ROWS } from '../../src/core/paper/paperModel.ts';
import { type PaperStrip, paperHeight, paperOf } from '../../src/core/paper/paperStrips.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { openExact } from '../support/compare.ts';
import { randomDesign } from '../support/randomDesign.ts';
import { tracedLight } from '../support/tracedLight.ts';

/** From the right, seen from above. */
const LAMP: Lamp = { around: 0, up: 0.9, share: 0.45 };
const NO_LAMP: Lamp = { ...LAMP, share: 0 };
const [WHITE, GRAY, RED, BLACK]: [Rgb, Rgb, Rgb, Rgb] = [
  [0.9, 0.9, 0.9],
  [0.7, 0.7, 0.7],
  [0.8, 0.06, 0.04],
  [0, 0, 0],
];
const HEIGHT = 20;

/** A strip that goes up on the canvas at this x, so that its sides look to the left and to the right. */
const wallAt = (x: number, length = 200): PaperStrip => ({
  closed: false,
  tips: { start: false, end: false },
  ref: { group: groupId('a'), strip: stripIndex(0) },
  nodes: [length / 2, -length / 2].map((y) => ({ x, y, cut: null, jumps: false })),
});
const modelOf = (strips: readonly PaperStrip[]) => new PaperModel(strips, 0.42, 0);

/** The light in the middle of a wall, on one side of it and from its bottom to its top. */
function lightOn(
  model: PaperModel,
  light: Float32Array,
  strip: number,
  side: 'left' | 'right',
): readonly Rgb[] {
  const { columns, mesh } = model;
  const wanted = side === 'right' ? 1 : -1;
  const [middle] = Array.from({ length: columns.count }, (_, column) => column)
    .filter((c) => columns.strip[c] === strip && Math.sign(columns.facing[2 * c] ?? 0) === wanted)
    .map((c) => ({ c, away: Math.abs(mesh.positions[c * ROWS * 3 + 1] ?? 0) }))
    .sort((a, b) => a.away - b.away);
  return Array.from({ length: ROWS }, (_, row) => {
    const at = ((middle?.c ?? Number.NaN) * ROWS + row) * 3;
    const [red = Number.NaN, green = Number.NaN, blue = Number.NaN] = light.subarray(at, at + 3);
    return [red, green, blue];
  });
}
const mean = (all: readonly Rgb[]): number =>
  all.flat().reduce((sum, value) => sum + value, 0) / (3 * all.length);
const redness = (all: readonly Rgb[]): number =>
  all.reduce((sum, [red, , blue]) => sum + red / blue, 0) / all.length;

function shineOn(strips: readonly PaperStrip[], shine: Partial<Shine> = {}) {
  const model = modelOf(strips);
  const light = new PaperLight(model);
  light.shine({ height: HEIGHT, lamp: LAMP, colors: strips.map(() => WHITE), table: WHITE, ...shine });
  return {
    model,
    light,
    on: (strip: number, side: 'left' | 'right') => lightOn(model, light.light, strip, side),
  };
}

describe('the plain light, which is there at once', () => {
  const lightAt = (light: PaperLight, model: PaperModel, facing: number) => {
    const column = [0, 1].find((c) => Math.sign(model.columns.facing[2 * c] ?? 0) === facing) ?? Number.NaN;
    return light.free[column * ROWS] ?? Number.NaN;
  };

  test('is brighter where the lamp is, and beside a bright table', () => {
    const model = modelOf([wallAt(0)]);
    const light = new PaperLight(model);
    light.glance(LAMP, WHITE);
    const [left, right] = [lightAt(light, model, -1), lightAt(light, model, 1)];
    expect(right).toBeGreaterThan(left * 1.2);
    light.glance(LAMP, BLACK);
    expect(lightAt(light, model, 1)).toBeLessThan(right);
  });

  test('is as bright as the table on edges that look up', () => {
    const model = modelOf([wallAt(0)]);
    const light = new PaperLight(model);
    light.glance({ ...LAMP, around: 2 }, WHITE);
    const { capRow, count } = model.columns;
    const upper = [...capRow].flatMap((row, cap) => (row < 0 ? [light.free[count * ROWS + cap * 4]] : []));
    expect(upper.length).toBeGreaterThan(0);
    expect(new Set(upper)).toEqual(new Set([1]));
  });

  test('is about that of a strip that stands alone, so that nothing jumps when the right one is there', () => {
    const { model, light, on } = shineOn([wallAt(0)]);
    light.glance(LAMP, WHITE);
    expect(Math.abs(mean(on(0, 'right')) - lightAt(light, model, 1))).toBeLessThan(0.15);
    expect(Math.abs(mean(on(0, 'left')) - lightAt(light, model, -1))).toBeLessThan(0.15);
  });
});

describe('the light between strips', () => {
  const two = [wallAt(0), wallAt(12)];

  test('gets less toward the table, and higher paper keeps off more of it', () => {
    const between = shineOn(two).on(0, 'right');
    const [bottom, top] = [between[0], between.at(-1)];
    if (!bottom || !top) throw new Error('No rows');
    expect(mean([bottom])).toBeLessThan(mean([top]) * 0.8);
    expect(mean(shineOn(two, { height: 2 * HEIGHT }).on(0, 'right'))).toBeLessThan(mean(between));
    // Outside, it is as if the other one wasn't there.
    expect(mean(shineOn(two).on(0, 'left'))).toBeCloseTo(mean(shineOn([wallAt(0)]).on(0, 'left')), 1);
  });

  test('is the same on both sides if there is no lamp', () => {
    const { on } = shineOn(two, { lamp: NO_LAMP });
    const [left, right] = [on(0, 'right'), on(1, 'left')];
    left.forEach((color, row) => {
      color.forEach((value, i) => {
        expect(value).toBeCloseTo(right[row]?.[i] ?? Number.NaN, 4);
      });
    });
  });

  test('takes the color of the paper beside it, and a bit of that shines through', () => {
    const { on } = shineOn(two, { colors: [WHITE, RED] });
    const [beside, behind] = [redness(on(0, 'right')) - 1, redness(on(0, 'left')) - 1];
    expect(beside).toBeGreaterThan(0.2);
    expect(behind).toBeGreaterThan(0);
    expect(behind).toBeLessThan(beside / 3);
    expect(redness(shineOn(two).on(0, 'right'))).toBeCloseTo(1, 4);
  });

  test('is brighter beside a bright table', () => {
    expect(mean(shineOn(two, { table: BLACK }).on(0, 'right'))).toBeLessThan(
      mean(shineOn(two).on(0, 'right')),
    );
  });

  test.each([
    { name: 'white paper', strips: two, colors: [WHITE, WHITE], table: WHITE },
    { name: 'white paper on a dark table', strips: two, colors: [WHITE, WHITE], table: BLACK },
    { name: 'gray paper with more room', strips: [wallAt(0), wallAt(30)], colors: [GRAY, GRAY], table: GRAY },
    { name: 'paper in red beside white', strips: two, colors: [WHITE, RED], table: WHITE },
  ])('is as bright as where many single rays of light end: $name', ({ strips, colors, table }) => {
    const { on } = shineOn(strips, { colors, table });
    const xs = strips.map(({ nodes }) => nodes[0]?.x ?? 0);
    for (const [strip, side] of [
      [0, 'right'],
      [1, 'left'],
      [0, 'left'],
    ] as const) {
      const traced = tracedLight({ xs, length: 200, height: HEIGHT, lamp: LAMP, colors, table }, strip, side);
      const [there, here] = [mean([traced]), mean(on(strip, side))];
      expect(Math.abs(here / there - 1), `${strip} ${side}: ${here}, traced ${there}`).toBeLessThan(0.05);
    }
  });

  test('changes with the height as if it was worked out for the first time', () => {
    const { model, light } = shineOn(two, { height: 5 });
    const shine: Shine = { height: 40, lamp: LAMP, colors: [WHITE, WHITE], table: WHITE };
    light.shine(shine);
    const again = new PaperLight(model);
    again.shine(shine);
    expect(light.light).toEqual(again.light);
  });
});

describe('the light once a strip is lifted', () => {
  // The last one is far away from the others.
  const strips = [wallAt(0), wallAt(12), wallAt(24), wallAt(900)];
  const { model, light } = shineOn(strips);
  const before = light.light.slice();
  const shine: Shine = { height: HEIGHT, lamp: LAMP, colors: strips.map(() => WHITE), table: WHITE };
  const aloft = light.shineAloft(shine, new Set([1]), GRAY);
  const change = (strip: number, side: 'left' | 'right') =>
    mean(lightOn(model, aloft, strip, side)) - mean(lightOn(model, before, strip, side));

  test('is that of the open for the strip itself: more than between the others, and more where the lamp is', () => {
    expect(change(1, 'left')).toBeGreaterThan(0.1);
    expect(change(1, 'right')).toBeGreaterThan(0.1);
    expect(mean(lightOn(model, aloft, 1, 'right'))).toBeGreaterThan(
      1.2 * mean(lightOn(model, aloft, 1, 'left')),
    );
  });

  test('is other light for those beside its place, and the same far away', () => {
    expect(Math.abs(change(0, 'right'))).toBeGreaterThan(0.01);
    for (const side of ['left', 'right'] as const) expect(change(3, side)).toBeCloseTo(0, 5);
  });

  // Those with an odd number are lifted.
  const many = Array.from({ length: 21 }, (_, i) => wallAt((i - 10) * 4));
  const odd = new Set(many.flatMap((_, i) => (i % 2 ? [i] : [])));
  const liftOdd = (others: Rgb) => {
    const all = shineOn(many);
    const lifted = all.light.shineAloft({ ...shine, colors: many.map(() => WHITE) }, odd, others);
    return (i: number, side: 'left' | 'right') => lightOn(all.model, lifted, i, side);
  };

  test('is less for those below it, which are in its shade', () => {
    const withoutOdd = shineOn(many.filter((_, i) => !odd.has(i)));
    expect(mean(liftOdd(GRAY)(10, 'right'))).toBeLessThan(0.9 * mean(withoutOdd.on(5, 'right')));
  });

  test('comes up from the others too, in the color that they have now', () => {
    expect(redness(liftOdd(GRAY)(11, 'left'))).toBeCloseTo(1, 4);
    expect(redness(liftOdd(RED)(11, 'left'))).toBeGreaterThan(1.02);
  });

  test('leaves that of the paper as it was', () => {
    expect(light.light).toEqual(before);
    light.shine(shine);
    expect(light.light).toEqual(before);
  });
});

// A picture works out what comes straight from the sky and the lamp by itself, and adds this.
test('the indirect part is all that depends on the colors of paper and table', () => {
  const strips = [wallAt(0), wallAt(12), wallAt(24)];
  const directIn = (color: Rgb, isLifted: boolean): number[] => {
    const light = new PaperLight(modelOf(strips));
    const shine: Shine = { height: HEIGHT, lamp: LAMP, colors: strips.map(() => color), table: color };
    light.shine(shine);
    const all = isLifted ? light.shineAloft(shine, new Set([1]), color) : light.light;
    return [...all].map((value, i) => value - (light.indirect[i] ?? Number.NaN));
  };
  for (const isLifted of [false, true]) {
    const [bright, dark] = [directIn(WHITE, isLifted), directIn(BLACK, isLifted)];
    expect(Math.max(...bright.map((value, i) => Math.abs(value - (dark[i] ?? Number.NaN))))).toBeLessThan(
      1e-5,
    );
    expect(Math.max(...dark)).toBeGreaterThan(0.5);
  }
});

test('no paper is black, glaring or without light, whatever the design is and whatever is lifted', async () => {
  const expectSound = (all: Float32Array) => {
    let [least, most] = [Infinity, -Infinity];
    for (const value of all) [least, most] = [Math.min(least, value), Math.max(most, value)];
    expect(all.every(Number.isFinite)).toBe(true);
    expect(least).toBeGreaterThanOrEqual(0);
    expect(most).toBeLessThan(3);
  };
  const check = (strips: readonly PaperStrip[], height: number, isLifted: (i: number) => boolean) => {
    if (strips.length === 0) return;
    const light = new PaperLight(modelOf(strips));
    const shine = { height, lamp: LAMP, colors: strips.map((_, i) => (i % 2 ? RED : WHITE)), table: WHITE };
    light.shine(shine);
    expectSound(light.light);
    expectSound(light.shineAloft(shine, new Set(strips.flatMap((_, i) => (isLifted(i) ? [i] : []))), GRAY));
  };
  for (const name of ['gallery/festival_colored', 'old/labyrinth_two_groups']) {
    const design = openExact(name);
    check(paperOf(design, traceDesign(design)), paperHeight(design.settings), (i) => i % 5 === 0);
  }
  await fc.assert(
    fc.property(randomDesign, fc.nat(3), ({ design }, lifted) => {
      check(paperOf(design, traceDesign(design)), paperHeight(design.settings), (i) => i === lifted);
    }),
    { numRuns: 60 },
  );
});
