import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, tileDefId } from '../../src/core/brand.ts';
import { closingLengths } from '../../src/core/exact/closing.ts';
import { ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import { exactLength, lengthValue, lengthVector, UNIT } from '../../src/core/exact/length.ts';
import { commonSize, type ExactLength, piFraction } from '../../src/core/exact/ring.ts';
import { round6 } from '../../src/core/geometry/numeric.ts';
import type { Polygon } from '../../src/core/geometry/polygon.ts';
import { apply, compose, rotation, translation } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import { EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { isPolygon } from '../../src/core/model/exactShape.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import type { ExactShape } from '../../src/core/model/tile.ts';
import { recognizeDesign } from '../../src/core/recognize/design.ts';
import { guessAngle, guessLength } from '../../src/core/recognize/guess.ts';
import { type Reading, recognizeShape } from '../../src/core/recognize/shape.ts';
import { typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { idSource } from '../support/compare.ts';
import { sizeOf } from '../support/exact.ts';

const cosine = (degrees: number, coeff = 1) => ({ coeff, angle: piFraction(degrees, 180) });
const PHI = exactLength(0, [cosine(36)]);
const ROOT2 = exactLength(0, [cosine(45)]);
const ROOT3 = exactLength(0, [cosine(30)]);
const half = ({ integer, cosines }: ExactLength) => exactLength(integer, cosines, 2);

describe('an angle', () => {
  test.each([
    [90, 1, 2],
    [360 / 7, 2, 7],
    [37, 37, 180],
    [62.5, 25, 72],
    // Rounded by whoever typed it.
    [128.57, 5, 7],
    [51.4, 2, 7],
    [128.6, 5, 7],
    // Next to the last side of a tile, which takes up all errors: in starter/57, medallion and a tile with 1.617 for φ.
    [115.7089, 9, 14],
    [67.5088, 3, 8],
    [107.9436, 3, 5],
  ])('of %d degrees is %d/%d of 180', (degrees, num, den) => {
    expect(guessAngle(degrees)).toEqual({ num, den });
  });

  test.each([105.8937, 127.9468, 112.0532, 121.5038, 133.4962, 89.5, Number.NaN])(
    'of %d degrees is no simple fraction',
    (degrees) => {
      expect(guessAngle(degrees)).toBeNull();
    },
  );

  test('that is a simple fraction is found again, although it is a little off', async () => {
    const fraction = fc
      .integer({ min: 1, max: 180 })
      .chain((den) => fc.integer({ min: 1, max: 2 * den - 1 }).map((num) => piFraction(num, den)));
    await fc.assert(
      fc.property(fraction, fc.double({ min: -1, max: 1, noNaN: true }), (angle, off) => {
        const error = (0.001 / angle.den ** 2) * off;
        expect(guessAngle(180 * (angle.num / angle.den + error))).toEqual(angle);
      }),
      { numRuns: 1000 },
    );
  });
});

describe('a length', () => {
  const context = { order: 1, established: [], isRest: false };
  const guesses = (length: number, order = 1) =>
    guessLength(length, { ...context, order }).map(({ value }) => value);

  test.each([
    [1, UNIT],
    [2, exactLength(2)],
    [1.5, exactLength(3, [], 2)],
    [0.35, exactLength(7, [], 20)],
    [0.333, exactLength(1, [], 3)],
    [1.667, exactLength(5, [], 3)],
    [1.618, PHI],
    [0.618, exactLength(0, [cosine(72)])],
    // biome-ignore lint/suspicious/noApproximativeNumericConstant: rounded on purpose
    [1.4142, ROOT2],
    [1.7321, ROOT3],
    [0.866, exactLength(0, [cosine(30)], 2)],
    [2.4142, exactLength(1, [cosine(45)])],
    // Nothing simple is near these, so they are what was typed.
    [1.234, exactLength(617, [], 500)],
    [1.1085, exactLength(2217, [], 2000)],
  ])('of %d is recognized', (length, wanted) => {
    expect(guesses(length)[0]).toEqual(wanted);
  });

  test('can need the angles of the tile', () => {
    // 2cos 67.5 degrees, typed wrong in the last decimal, in Medallion.
    expect(guesses(0.7652, 8)[0]).toEqual(exactLength(0, [cosine(67.5)]));
    expect(guesses(0.7652, 5)[0]).toEqual(exactLength(1913, [], 2500));
    expect(guesses(1.902, 10)[0]).toEqual(exactLength(0, [cosine(18)]));
  });

  test('that could be one of several gives them all', () => {
    expect(guesses(1.62)).toEqual([exactLength(81, [], 50), PHI]);
    expect(guesses(1.618)).toEqual([PHI, exactLength(809, [], 500)]);
    // But not if there is no doubt.
    expect(guesses(1.25)).toHaveLength(1);
  });

  test('with 2 decimals can be rounded, but whatever is off by a lot needs proof', () => {
    const doubtful = (length: number, order = 1) =>
      guessLength(length, { ...context, order }).map(({ value, needsProof = false }) => [value, needsProof]);
    expect(doubtful(1.41)).toEqual([
      [exactLength(141, [], 100), false],
      [ROOT2, true],
    ]);
    expect(doubtful(1.73)).toEqual([
      [exactLength(173, [], 100), false],
      [ROOT3, true],
    ]);
    // 2cos 22.5 and 2cos 18 degrees. That they are round numbers says nothing.
    expect(doubtful(1.85, 8)).toEqual([
      [exactLength(37, [], 20), false],
      [exactLength(0, [cosine(22.5)]), true],
    ]);
    expect(doubtful(1.9, 5)).toEqual([
      [exactLength(19, [], 10), false],
      [exactLength(0, [cosine(18)]), true],
    ]);
    // Nobody rounds √2 like that.
    expect(doubtful(1.4101)).toEqual([[exactLength(14101, [], 10_000), false]]);
  });

  test('without any pattern is not recognized', () => {
    for (const length of [0.878034, 1.23456, 0.8965261]) expect(guesses(length)).toEqual([]);
  });

  test('can be the same as one that another tile needs', () => {
    const side = exactLength(2, [cosine(18), cosine(36, -1), cosine(54, -1)]);
    expect(lengthValue(side)).toBeCloseTo(1.1085085, 6);
    expect(guessLength(1.1085, { ...context, order: 2, established: [side] })[0]?.value).toBe(side);
    expect(guessLength(1.12, { ...context, order: 2, established: [side] })[0]?.value).toEqual(
      exactLength(28, [], 25),
    );
  });
});

/** The vertices as a file has them: turned, somewhere, and rounded. */
function asInFile(shape: ExactShape, turn = 0, x = 0, y = 0): Polygon<'tile'> {
  const place = compose(translation<'tile'>(x, y), rotation<'tile'>(turn));
  return shapeVertices(shape)
    .map((vertex) => apply(place, vertex))
    .map((vertex) => ({ x: round6(vertex.x), y: round6(vertex.y) }));
}

function read(vertices: Polygon<'tile'>, established: readonly ExactLength[] = []) {
  const result = recognizeShape(vertices, established);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

function typed(lengths: string, angles: string): Polygon<'tile'> {
  const def = typedTileDef({ lengths, angles }, idSource());
  if (!def.ok) throw new Error(JSON.stringify(def.error));
  return shapeVertices(def.value.shape);
}

describe('a shape', () => {
  test('that is a regular polygon with sides of 1 is one', () => {
    for (let sides = 3; sides <= 20; sides++) {
      const [reading] = read(shapeVertices({ kind: 'regular', sides })).readings;
      expect(reading).toMatchObject({ shape: { kind: 'regular', sides } });
      expect(reading.moved).toBeLessThan(1e-9);
    }
    // In gallery/wreath, the first side points the other way.
    const turned = shapeVertices({ kind: 'regular', sides: 20 }).map(({ x, y }) => ({ x: -x, y: -y }));
    const [{ shape, toMeasured }] = read(turned).readings;
    expect(shape).toEqual({ kind: 'regular', sides: 20 });
    expect(toMeasured.a).toBeCloseTo(-1, 9);
    // With longer sides it is written out.
    const large = shapeVertices({ kind: 'regular', sides: 5 }).map(({ x, y }) => ({
      x: 1.5 * x,
      y: 1.5 * y,
    }));
    expect(read(large).readings[0].shape).toEqual({
      kind: 'exact',
      angles: Array.from({ length: 5 }, () => piFraction(3, 5)),
      lengths: Array.from({ length: 5 }, () => exactLength(3, [], 2)),
    });
  });

  test('can have a side that only follows from the others', () => {
    // starter/57, with 0.696 for the first side.
    const pentagon = typed(
      '[0.696,1,1,1,1]',
      '[115.7142857,102.8571429,102.8571429,102.8571429,115.7142857]',
    );
    const { readings, established } = read(pentagon);
    expect(readings).toHaveLength(1);
    expect(readings[0].moved).toBeGreaterThan(0.001);
    expect(readings[0].moved).toBeLessThan(0.01);
    expect(established.map(lengthValue)).toEqual([1, expect.closeTo(0.695895487, 9)]);
    // old/octamania. Two sides, in different directions.
    const other = typed('[1,0.5412,1,1,0.5412]', '[112.5,112.5,90,112.5,112.5]');
    const length = exactLength(0, [cosine(22.5), cosine(67.5, -1)], 2);
    expect(read(other).readings[0].shape).toMatchObject({ lengths: [UNIT, length, UNIT, UNIT, length] });
  });

  test('needs φ where someone typed 1.62, if it only closes with that', () => {
    const kite = typed('[1.62,1,1,1.62]', '[72,144,72,72]');
    const { readings, established } = read(kite);
    expect(readings).toHaveLength(1);
    expect(readings[0].shape).toMatchObject({ lengths: [PHI, UNIT, UNIT, PHI] });
    expect(new Set(established.map((length) => lengthValue(length).toFixed(9)))).toEqual(
      new Set(['1.618033989', '1.000000000']),
    );
  });

  test('has a side of 1 also if it took up the rounding errors of the others', () => {
    const triangle = typed('[1.62,1.62,1]', '[36,72,72]');
    expect(read(triangle).readings.map(({ shape }) => shape)).toMatchObject([
      { lengths: [PHI, PHI, UNIT] },
      // It is 1.00122 long, which follows from sides of exactly 1.62.
      { lengths: [exactLength(81, [], 50), exactLength(81, [], 50), {}] },
    ]);
  });

  test('says nothing for certain about its lengths if a larger one would close as well', () => {
    const large = typed('[1.62,1.62,1.9]', '[72,54,54]');
    const { readings, established } = read(large);
    // The first one has simple lengths for all sides.
    expect(readings.map(({ shape }) => shape)).toMatchObject([
      { lengths: [PHI, PHI, exactLength(0, [cosine(18)])] },
      { lengths: [exactLength(81, [], 50), exactLength(81, [], 50), {}] },
    ]);
    expect(established).toEqual([]);
    // Otherwise the 1.62 of this tile would count as the same, and its side of 1 would be 1.0012 long.
    const small = typed('[1,1.62,1.62]', '[72,36,72]');
    for (const vertices of [
      [large, small],
      [small, large],
    ]) {
      const palette = vertices.map((polygon, i) => ({
        id: tileDefId(`${i}`),
        shape: { kind: 'measured' as const, vertices: polygon },
        motif: { kind: 'none' as const },
      }));
      const { design } = recognizeDesign({ ...EMPTY_DESIGN, palette });
      expect(design.palette[vertices.indexOf(small)]?.shape).toMatchObject({ lengths: [UNIT, PHI, PHI] });
    }
  });

  /** Tiles with simple sides and the angles at their ends. */
  const SIMPLE: readonly (readonly [lengths: readonly ExactLength[], angles: readonly number[]])[] = [
    [
      [ROOT2, UNIT, UNIT],
      [45, 90, 45],
    ],
    [
      [UNIT, ROOT3, exactLength(2)],
      [90, 30, 60],
    ],
    [
      [UNIT, UNIT, ROOT3],
      [120, 30, 30],
    ],
    [
      [PHI, UNIT, UNIT, PHI],
      [72, 144, 72, 72],
    ],
    [
      [PHI, UNIT, UNIT, UNIT],
      [72, 108, 108, 72],
    ],
    [
      [exactLength(0, [cosine(22.5)]), UNIT, UNIT],
      [22.5, 135, 22.5],
    ],
    [
      [exactLength(0, [cosine(18)]), PHI, PHI],
      [54, 72, 54],
    ],
    [
      [UNIT, UNIT, exactLength(1, [cosine(45)]), UNIT],
      [135, 45, 45, 135],
    ],
    // Typed with 1.73 and 0.87, two angles of this one are off by 0.57 degrees.
    [
      [ROOT3, half(ROOT3), half(ROOT3), half(ROOT3)],
      [60, 120, 120, 60],
    ],
  ];

  test('can have been typed with 2 decimals, whichever side came last and had to close it', () => {
    let farthest = 0;
    for (const [lengths, angles] of SIMPLE) {
      lengths.forEach((_, first) => {
        const from = <T>(list: readonly T[]) => [...list.slice(first), ...list.slice(0, first)];
        const sizes = from(lengths).map((length) => lengthValue(length).toFixed(2));
        const outline = typed(`[${sizes}]`, `[${from(angles)}]`);
        const wanted = from(lengths).map(lengthValue);
        const isWanted = ({ shape }: Reading) =>
          shape.kind === 'exact' &&
          shape.lengths.every((length, side) => Math.abs(lengthValue(length) - (wanted[side] ?? 0)) < 1e-9);
        // Some of them also close with the sizes that were typed, so there are other readings.
        const found = read(outline).readings.find(isWanted);
        const { moved } = defined(found, `reading of ${sizes}`);
        farthest = Math.max(farthest, moved);
      });
    }
    expect(farthest).toBeGreaterThan(0.2);
    // This one would have to move by 0.26 px.
    expect(recognizeShape(typed('[1.18,1.18,1.9,1.9]', '[144,72,72,72]'), []).ok).toBe(false);
  });

  test('says for certain only what all of its readings have in common', () => {
    // The long side is as much longer than the short one as the others are long, with 1.62 or with φ.
    const { readings, established } = read(typed('[1.62,0.62,1,0.62]', '[60,120,120,60]'));
    expect(readings.length).toBeGreaterThan(1);
    expect(established).toEqual([]);
  });

  test('keeps its sizes if they are not simple, and mostly stays measured', async () => {
    const counts = { all: 0, recognized: 0, otherSizes: 0 };
    await fc.assert(
      fc.property(anySizes, ({ lengths, angles }) => {
        const def = typedTileDef({ lengths: `[${lengths}]`, angles: `[${angles}]` }, idSource());
        if (!def.ok) return;
        counts.all++;
        const result = recognizeShape(shapeVertices(def.value.shape), []);
        if (!result.ok) return;
        counts.recognized++;
        const [{ shape }] = result.value.readings;
        const found = shape.kind === 'exact' ? shape.lengths.map(lengthValue) : [];
        // One of the typed sides can follow from the others, as the last one does.
        const changed = lengths.slice(0, -1).filter((length, i) => Math.abs(length - (found[i] ?? 0)) > 1e-6);
        if (changed.length > 1) counts.otherSizes++;
      }),
      { numRuns: 3000, seed: 1 },
    );
    expect(counts.all).toBeGreaterThan(1000);
    expect(counts.recognized / counts.all).toBeLessThan(0.3);
    // By chance, one looks like a simple length, and then another one follows from it.
    expect(counts.otherSizes / counts.all).toBeLessThan(0.012);
  });

  test('that closes with any length can have several readings, and says nothing about the length', () => {
    const { readings, established } = read(typed('[1.62,1,1.62,1]', ''));
    expect(readings.map(({ shape }) => shape)).toMatchObject([
      { lengths: [exactLength(81, [], 50), UNIT, exactLength(81, [], 50), UNIT] },
      { lengths: [PHI, UNIT, PHI, UNIT] },
    ]);
    expect(established).toEqual([]);
    // Unless another tile knows it.
    const again = read(typed('[1.1085,1,1.1085,1]', ''), [
      exactLength(2, [cosine(18), cosine(36, -1), cosine(54, -1)]),
    ]);
    expect(again.readings[0].shape).toMatchObject({ lengths: [{ integer: 2 }, UNIT, { integer: 2 }, UNIT] });
  });

  test('is not recognized if its angles or sides are not', () => {
    // From starter/altair.
    const pentagon = typed('[1,1,0.950806,0.950806,1]', '[105,112.0532,105.8937,112.0532,105]');
    expect(recognizeShape(pentagon, [])).toEqual({ ok: false, error: 'angles' });
    expect(recognizeShape(typed('[0.878034,0.878034,0.878034,0.878034]', ''), [])).toEqual({
      ok: false,
      error: 'sides',
    });
    // Three unknown sides are too many to work out.
    const hexagon = typed('[1,1.23456,1,1,1.23456,1]', '[120,120,120,120,120,120]');
    expect(recognizeShape(hexagon, []).ok).toBe(false);
    // All in one place.
    const point = Array.from({ length: 4 }, () => ({ x: 0, y: 0 }));
    expect(recognizeShape(point, []).ok).toBe(false);
    expect(recognizeShape([{ x: Number.NaN, y: 0 }, ...point], []).ok).toBe(false);
  });

  test('has the same corners and sides afterwards, wherever it was', async () => {
    const counts = { all: 0, several: 0, otherLengths: 0 };
    await fc.assert(
      fc.property(anyPolygon, fc.double({ min: -4, max: 4, noNaN: true }), fc.nat(90), (shape, turn, x) => {
        const vertices = asInFile(shape, turn, x, -x);
        const { readings } = read(vertices);
        counts.all++;
        if (readings.length > 1) counts.several++;
        const [{ shape: found, toMeasured }] = readings;
        if (found.kind === 'regular') expect(new Set(shape.lengths.map(lengthValue))).toEqual(new Set([1]));
        else expect(found).toMatchObject({ kind: 'exact', angles: shape.angles });
        expect(isPolygon(found)).toBe(true);
        shapeVertices(found).forEach((vertex, i) => {
          expect(distance(apply(toMeasured, vertex), defined(vertices[i], 'vertex'))).toBeLessThan(0.1);
        });
        const isAsLong = (length: ExactLength, i: number) =>
          Math.abs(lengthValue(length) - lengthValue(defined(shape.lengths[i], 'length'))) < 1e-9;
        if (found.kind === 'exact' && !found.lengths.every(isAsLong)) counts.otherLengths++;
      }),
      { numRuns: 400, seed: 1 },
    );
    expect(counts.several / counts.all).toBeLessThan(0.05);
    // Two sides that follow from the others can also look simple by chance, with a third one that then doesn't.
    expect(counts.otherLengths / counts.all).toBeLessThan(0.01);
  });

  test('never moves a vertex by more than a quarter of a pixel, and always closes', async () => {
    const vertices = fc.array(
      fc.record({
        x: fc.double({ min: -60, max: 60, noNaN: true }),
        y: fc.double({ min: -60, max: 60, noNaN: true }),
      }),
      { minLength: 3, maxLength: 6 },
    );
    // Real shapes that are a little off.
    const nearly = fc
      .tuple(
        anyPolygon,
        fc.array(fc.double({ min: -0.2, max: 0.2, noNaN: true }), { minLength: 40, maxLength: 40 }),
      )
      .map(([shape, off]) =>
        shapeVertices(shape).map(({ x, y }, i) => ({
          x: x + (off[2 * i] ?? 0),
          y: y + (off[2 * i + 1] ?? 0),
        })),
      );
    let recognized = 0;
    await fc.assert(
      fc.property(fc.oneof(vertices, nearly), (polygon) => {
        const result = recognizeShape(polygon, []);
        if (!result.ok) return;
        recognized++;
        for (const { shape, toMeasured } of result.value.readings) {
          expect(isPolygon(shape)).toBe(true);
          expect(shapeVertices(shape)).toHaveLength(polygon.length);
          shapeVertices(shape).forEach((vertex, i) => {
            expect(distance(apply(toMeasured, vertex), defined(polygon[i], 'vertex'))).toBeLessThan(0.25);
          });
        }
      }),
      { numRuns: 400, seed: 1 },
    );
    expect(recognized).toBeGreaterThan(5);
  });
});

/** Convex, with angles that are multiples of 15 or 18 degrees and arbitrary sides, rounded to 2 decimals. */
const anySizes = fc
  .record({
    order: fc.constantFrom(10, 12),
    turns: fc.uniqueArray(fc.nat(1000), { minLength: 3, maxLength: 6 }),
    sizes: fc.array(fc.integer({ min: 400, max: 2500 }), { minLength: 6, maxLength: 6 }),
  })
  .map(({ order, turns, sizes }) => {
    const steps = [...new Set([0, ...turns.map((turn) => turn % (2 * order))])].sort((a, b) => a - b);
    const headings = steps.map((step) => (Math.PI * step) / order);
    const known = sizes.slice(0, steps.length - 2).map((size) => size / 1000);
    const [x, y] = [Math.cos, Math.sin].map((part) =>
      known.reduce((sum, length, i) => sum + length * part(headings[i] ?? 0), 0),
    );
    const [first = 0, second = 0] = headings.slice(-2);
    // The last two sides lead back to the start.
    const across = Math.sin(second - first);
    const rest = [second, first].map(
      (heading) => ((y ?? 0) * Math.cos(heading) - (x ?? 0) * Math.sin(heading)) / across,
    );
    const lengths = [...known, rest[0] ?? 0, -(rest[1] ?? 0)];
    const angles = steps.map((step, i) => {
      const turn = (steps[i + 1] ?? 2 * order) - step;
      return 180 - (180 * turn) / order;
    });
    return { lengths: lengths.map((length) => Number(length.toFixed(2))), angles };
  })
  .filter(
    ({ lengths, angles }) =>
      lengths.length > 2 && lengths.every((length) => length > 0.3) && angles.every((angle) => angle > 0),
  );

/** Convex, with simple sides except for two that follow from the others. */
const anyPolygon: fc.Arbitrary<ExactShape> = fc
  .record({
    order: fc.constantFrom(4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 18),
    turns: fc.uniqueArray(fc.nat(1000), { minLength: 3, maxLength: 9 }),
    lengths: fc.array(
      fc.constantFrom(UNIT, UNIT, exactLength(3, [], 2), exactLength(7, [], 20), PHI, ROOT2),
      {
        minLength: 9,
        maxLength: 9,
      },
    ),
  })
  .map(({ order, turns, lengths }): ExactShape | null => {
    const steps = [...new Set([0, ...turns.map((turn) => turn % (2 * order))])].sort((a, b) => a - b);
    const known = lengths.slice(0, steps.length - 2);
    const size = commonSize([sizeOf(order), sizeOf(20, 20)]);
    const [first, second] = steps.slice(-2);
    if (!size || first === undefined || second === undefined || known.length === 0) return null;
    const ring = ringOf(size.order);
    const unit = size.order / order;
    const sum = known.reduce(
      (at, length, i) =>
        ring.add(at, ring.rotate(lengthVector(length, size), defined(steps[i], 'step') * unit)),
      ring.zero,
    );
    const rest = closingLengths(sum, [first * unit, second * unit], size);
    if (!rest || rest.some((length) => lengthValue(length) < 0.2)) return null;
    const angles = steps.map((step, i) => {
      const before = i === 0 ? defined(steps.at(-1), 'step') - 2 * order : defined(steps[i - 1], 'step');
      return piFraction(order - (step - before), order);
    });
    return { kind: 'exact', angles, lengths: [...known, ...rest] };
  })
  .filter((shape) => shape !== null)
  // Sides that are nearly but not quite equal are taken for equal ones.
  .filter(({ lengths }) => {
    const values = lengths.map(lengthValue);
    return values.every((a) => values.every((b) => Math.abs(a - b) < 1e-9 || Math.abs(a - b) > 0.01));
  })
  .filter(({ angles }) => angles.every(({ num }) => num > 0));
