// Colors belong to strips, but strips are traced anew after every change. These tests change designs at random
// and check which strips have which color afterwards.
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  colorGroupId,
  defined,
  degrees,
  edgeIndex,
  type GroupId,
  hexColor,
  strandIndex,
  tileId,
} from '../../src/core/brand.ts';
import { cropStrands } from '../../src/core/crop/crop.ts';
import { cropSpots } from '../../src/core/crop/cropSpots.ts';
import { convexHull, polygonAround } from '../../src/core/geometry/hull.ts';
import { identity, type Point } from '../../src/core/geometry/space.ts';
import type { ColorGroup, Design, PaintedStrand, StrandPart } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import type { StrandSpec } from '../../src/core/model/tile.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { findPaintedPieces } from '../../src/core/slfm/paintedPieces.ts';
import {
  hiddenColors,
  mainColor,
  namedStrips,
  recolorStrips,
  strandsOf,
} from '../../src/core/trace/recolor.ts';
import type { Strip, TracedGroup } from '../../src/core/trace/strip.ts';
import { mustRun, run } from '../support/commands.ts';
import { idSource, openCorpus } from '../support/compare.ts';
import { uncropped as withoutCrop } from '../support/crops.ts';
import { generatedStrands, traceAll } from '../support/trace.ts';

const SEED = { seed: 20150729, numRuns: 150 };
const DESIGNS = new Map(
  ['starter/848', 'starter/57', 'starter/hexagons', 'gallery/foliage', 'gallery/sunburst'].map((name) => [
    name,
    openCorpus(name).design,
  ]),
);
const HEXES = ['#F44336', '#2196F3', '#4CAF50', '#FFC107'];

const trace = (design: Design) => traceAll(design, generatedStrands(design));

/** Strips by group and number, with the hex value of their color. */
type Paint = ReadonlyMap<string, string>;
const nameOf = (group: GroupId, strip: number) => `${group}/${strip}`;

const paintOf = (design: Design, traced: readonly TracedGroup[]): Paint =>
  new Map(
    recolorStrips(design.colors, traced).flatMap(({ color, strips }) =>
      strips.map(({ group, strip }) => [nameOf(group, strip), color.color]),
    ),
  );

/** Paints strips with the colors at the given numbers in HEXES, or not at all for other numbers. */
function painted(design: Design, traced: readonly TracedGroup[], choices: readonly number[]) {
  const all = traced.flatMap((group) => group.strips.map((strip) => ({ group, strip })));
  const paint = new Map<string, string>();
  const strips = HEXES.map((): (readonly PaintedStrand[])[] => []);
  all.forEach(({ group, strip }, i) => {
    const choice = defined(choices[i % choices.length], 'choice');
    if (choice >= HEXES.length) return;
    strips[choice]?.push(strandsOf(strip, group));
    paint.set(nameOf(group.group, strip.index), defined(HEXES[choice], 'color'));
  });
  const colors = strips.flatMap((own, i): readonly ColorGroup[] => {
    const color = defined(hexColor(HEXES[i] ?? ''), 'color');
    return own.length === 0 ? [] : [{ id: colorGroupId(color), color, strips: own }];
  });
  return { design: mustRun(design, { kind: 'setColors', colors }, idSource('new')), paint };
}

/** Corners anywhere on the design, which mostly makes regions that cut strands. */
function cropped(design: Design, corners: readonly number[]): Design {
  const groups = design.groups.map((group) => {
    const spots = cropSpots(indexDesign(design), group.id);
    const polygon = polygonAround(corners.map((n) => defined(spots[n % spots.length], 'spot').at));
    return { ...group, crop: polygon && { corners: polygon, isOn: true } };
  });
  return { ...design, groups };
}

const anyDesign = fc.constantFrom(...DESIGNS.keys());
const uncropped = (name: string): Design => withoutCrop(defined(DESIGNS.get(name), 'design'));
const corners = fc.array(fc.nat(1e6), { minLength: 3, maxLength: 7 });
const choices = fc.array(fc.nat(HEXES.length + 1), { minLength: 40, maxLength: 40 });

/** Strands that a crop line cut into pieces of different strips. */
function sharedStrands(traced: readonly TracedGroup[]): number {
  const strips = new Map<string, Set<Strip>>();
  for (const group of traced) {
    for (const strip of group.strips) {
      for (const { tile, strand } of strandsOf(strip, group)) {
        const key = `${tile}/${strand}`;
        strips.set(key, (strips.get(key) ?? new Set()).add(strip));
      }
    }
  }
  return [...strips.values()].filter((all) => all.size > 1).length;
}

describe('colors in a cropped design', () => {
  test('stay on exactly the strips that were painted, however often it is traced', async () => {
    let cut = 0;
    await fc.assert(
      fc.property(anyDesign, corners, choices, (name, region, chosen) => {
        const design = cropped(uncropped(name), region);
        const traced = trace(design);
        cut += sharedStrands(traced);
        const before = painted(design, traced, chosen);
        expect(paintOf(before.design, traced)).toEqual(before.paint);
        const colors = recolorStrips(before.design.colors, traced).map(({ color }) => color);
        expect(colors).toEqual(before.design.colors);
      }),
      SEED,
    );
    expect(cut).toBeGreaterThan(100);
  });

  test('are found in a file, which only names whole strands', async () => {
    let certain = 0;
    let unknown = 0;
    await fc.assert(
      fc.property(anyDesign, corners, choices, (name, region, chosen) => {
        const design = cropped(uncropped(name), region);
        // In the legacy app, loose pieces were strips too and could be painted.
        const traced = traceAll(design, generatedStrands(design), true);
        const before = painted(design, traced, chosen);
        const named = ({ tile, strand }: PaintedStrand) => ({ tile, strand });
        const inFile = before.design.colors.map((color) => ({
          ...color,
          strips: color.strips.map((strip) => strip.map(named)),
        }));
        const opened = { ...before.design, colors: findPaintedPieces(inFile, traced) };
        expect(validateDesign(opened)).toEqual([]);
        const after = paintOf(opened, traced);
        expect(after.size).toBe(before.paint.size);

        // Strips that are nothing but pieces of the same strands have the same name in a file.
        const strips = traced.flatMap((group) =>
          group.strips.map((strip) => ({
            name: nameOf(group.group, strip.index),
            inFile: strandsOf(strip, group)
              .map(({ tile, strand }) => `${tile}/${strand}`)
              .sort()
              .join(' '),
          })),
        );
        for (const strip of strips) {
          if (strips.some((other) => other !== strip && other.inFile === strip.inFile)) {
            unknown++;
            continue;
          }
          certain++;
          expect(after.get(strip.name), strip.name).toBe(before.paint.get(strip.name));
        }
      }),
      SEED,
    );
    expect(certain).toBeGreaterThan(unknown * 20);
  });

  test('are found on all that is left of a strip that was painted before the crop', () => {
    const start = uncropped('starter/848');
    const design = cropped(start, [44, 39, 6, 20]);
    const traced = trace(design);
    const color = defined(hexColor('#F00'), 'color');
    /** The strips that have a piece of each strand. */
    const stripsOn = new Map<string, Set<string>>();
    for (const group of traced) {
      for (const strip of group.strips) {
        for (const { tile, strand } of strandsOf(strip, group)) {
          const key = `${tile}/${strand}`;
          stripsOn.set(key, (stripsOn.get(key) ?? new Set()).add(nameOf(group.group, strip.index)));
        }
      }
    }
    const seen = { several: 0, hidden: 0 };
    for (const group of trace(start)) {
      for (const strip of group.strips) {
        const strands = strandsOf(strip, group);
        const found = (listed: readonly PaintedStrand[]) =>
          findPaintedPieces([{ id: colorGroupId('red'), color, strips: [listed] }], traced);
        const colors = found(strands);
        // A loop can run through two pieces of one strand, which the file then names twice.
        expect(found([...strands, ...strands])).toEqual(colors);
        const on = strands.map(({ tile, strand }) => stripsOn.get(`${tile}/${strand}`) ?? new Set<string>());
        // Strands that two strips share can't tell which of them was painted.
        const wanted = new Set(on.filter(({ size }) => size === 1).flatMap((names) => [...names]));
        if (wanted.size > 0) {
          expect(new Set(paintOf({ ...design, colors }, traced).keys())).toEqual(wanted);
        }
        // What the crop hides is still painted without it.
        const hidden = strands.filter((_, i) => on[i]?.size === 0);
        expect(colors.flatMap(({ strips }) => strips.flat())).toEqual(expect.arrayContaining(hidden));
        if (wanted.size > 1) seen.several++;
        if (hidden.length > 0) seen.hidden++;
      }
    }
    expect(seen.several).toBeGreaterThan(0);
    expect(seen.hidden).toBeGreaterThan(0);
  });
});

test('a piece of a strand is not painted because its neighbour now reaches a little into it', () => {
  // Corners that cut strands into pieces of different strips.
  const design = cropped(uncropped('starter/848'), [44, 39, 6, 20]);
  const traced = trace(design);
  const pieces = traced.flatMap((group) =>
    group.strips.flatMap((strip) =>
      strandsOf(strip, group).map((strand) => ({ strand, strip: strip.index })),
    ),
  );
  let checked = 0;
  for (const { strand, strip } of pieces) {
    const next = pieces.find(
      (other) =>
        other.strip !== strip &&
        other.strand.tile === strand.tile &&
        other.strand.strand === strand.strand &&
        (other.strand.part?.[0] ?? 0) >= (strand.part?.[1] ?? 1),
    )?.strand.part;
    if (!next || !strand.part) continue;
    // As after a slight change of the motif.
    const part = [strand.part[0], next[0] + 0.05 * (next[1] - next[0])] as const;
    const color = defined(hexColor('#F00'), 'color');
    const colors = [{ id: colorGroupId('red'), color, strips: [[{ ...strand, part }]] }];
    expect(recolorStrips(colors, traced).flatMap((found) => found.strips.map((s) => s.strip))).toEqual([
      strip,
    ]);
    // That can be written down in parts, which must make no difference.
    const parts = [[part[0], next[0]] as const, [next[0], part[1]] as const];
    const inParts = [
      { id: colorGroupId('red'), color, strips: parts.map((one) => [{ ...strand, part: one }]) },
    ];
    expect(recolorStrips(inParts, traced).flatMap((found) => found.strips.map((s) => s.strip))).toEqual([
      strip,
    ]);
    // A fifth of the neighbour is enough for it to be painted too.
    const further = [strand.part[0], next[0] + 0.2 * (next[1] - next[0])] as const;
    const reaching = [{ id: colorGroupId('red'), color, strips: [[{ ...strand, part: further }]] }];
    expect(recolorStrips(reaching, traced)[0]?.strips).toHaveLength(2);
    checked++;
  }
  expect(checked).toBeGreaterThan(0);
});

test('a difference in length that nobody could see is a tie, which the first color wins', () => {
  const [a, b] = [0, 1].map((i) => ({ tile: tileId('a tile'), strand: strandIndex(i) }));
  if (!a || !b) throw new Error('No strands');
  const colors = [a, b].map((strand, i): ColorGroup => {
    const color = defined(hexColor(HEXES[i] ?? ''), 'color');
    return { id: colorGroupId(color), color, strips: [[strand]] };
  });
  const winner = (...lengths: readonly number[]) => mainColor({ strands: [a, b], lengths }, colors)?.color;
  expect([winner(100, 90), winner(100, 100), winner(100, 100.04)]).toEqual([HEXES[0], HEXES[0], HEXES[0]]);
  expect(winner(100, 100.06)).toBe(HEXES[1]);
});

describe('cropping a painted design', () => {
  /** The whole strip that each piece was cut from. */
  const wholes = (whole: readonly TracedGroup[]) =>
    new Map(
      whole.flatMap((group) =>
        group.strips.flatMap((strip) =>
          strandsOf(strip, group).map(({ tile, strand }) => [
            `${tile}/${strand}`,
            nameOf(group.group, strip.index),
          ]),
        ),
      ),
    );

  test('leaves every piece of a strip in its color, and unpainted strips unpainted', async () => {
    await fc.assert(
      fc.property(anyDesign, corners, choices, (name, region, chosen) => {
        const start = uncropped(name);
        const whole = trace(start);
        const { design, paint } = painted(start, whole, chosen);
        const after = cropped(design, region);
        const pieces = trace(after);
        const strips = wholes(whole);
        const wanted = new Map<string, string>();
        for (const group of pieces) {
          for (const strip of group.strips) {
            const { tile, strand } = defined(strandsOf(strip, group)[0], 'strand');
            const color = paint.get(defined(strips.get(`${tile}/${strand}`), 'strip'));
            if (color) wanted.set(nameOf(group.group, strip.index), color);
          }
        }
        expect(paintOf(after, pieces)).toEqual(wanted);
      }),
      SEED,
    );
  });

  test('and painting it then keeps the colors of strips that it hides', async () => {
    let hidden = 0;
    await fc.assert(
      fc.property(anyDesign, corners, choices, choices, (name, region, chosen, again) => {
        const start = uncropped(name);
        const whole = trace(start);
        const { design, paint } = painted(start, whole, chosen);
        const small = cropped(design, region);
        const pieces = trace(small);
        // All the strips that can be seen get new colors.
        const repainted = painted(small, pieces, again);
        const colors = [...repainted.design.colors, ...hiddenColors(design.colors, pieces)];
        const saved = mustRun(small, { kind: 'setColors', colors }, idSource('again'));
        expect(paintOf(saved, pieces)).toEqual(repainted.paint);

        const shown = new Set([...wholes(pieces).keys()]);
        const after = paintOf(withoutCrop(saved), whole);
        for (const group of whole) {
          for (const strip of group.strips) {
            if (strandsOf(strip, group).some(({ tile, strand }) => shown.has(`${tile}/${strand}`))) continue;
            const key = nameOf(group.group, strip.index);
            expect(after.get(key), key).toBe(paint.get(key));
            if (paint.has(key)) hidden++;
          }
        }
      }),
      SEED,
    );
    expect(hidden).toBeGreaterThan(100);
  });

  test('and removing the crop gives a strip the color that is on most of its length', async () => {
    let mixed = 0;
    await fc.assert(
      fc.property(anyDesign, corners, choices, (name, region, chosen) => {
        const start = uncropped(name);
        const small = cropped(start, region);
        const pieces = trace(small);
        const { design, paint } = painted(small, pieces, chosen);
        const whole = trace(start);
        const strips = wholes(whole);
        const shares = new Map<string, Map<string, number>>();
        for (const { group, strip, strands, lengths } of pieces.flatMap(namedStrips)) {
          const color = paint.get(nameOf(group.group, strip.index));
          if (!color) continue;
          strands.forEach(({ tile, strand }, i) => {
            const name = defined(strips.get(`${tile}/${strand}`), 'strip');
            const own = shares.get(name) ?? new Map<string, number>();
            shares.set(name, own.set(color, (own.get(color) ?? 0) + defined(lengths[i], 'length')));
          });
        }
        const after = paintOf(withoutCrop(design), whole);
        expect(new Set(after.keys())).toEqual(new Set(shares.keys()));
        for (const [name, own] of shares) {
          const share = own.get(defined(after.get(name), 'color')) ?? 0;
          expect(share).toBeGreaterThan(Math.max(...own.values()) - 0.1);
          if (own.size > 1) mixed++;
        }
      }),
      SEED,
    );
    expect(mixed).toBeGreaterThan(50);
  });
});

describe('the part of a strand that a crop leaves', () => {
  const at = (x: number, y: number) => ({ x, y });
  /** Its sides are at 50 and -50. */
  const SQUARE = {
    kind: 'measured',
    vertices: [at(50, 50), at(-50, 50), at(-50, -50), at(50, -50)],
  } as const;
  const on = (side: 'bottom' | 'left' | 'top' | 'right', proportion = 0.5): StrandSpec['start'] => ({
    edge: edgeIndex(['bottom', 'left', 'top', 'right'].indexOf(side), 4),
    proportion,
  });

  /** The parts that are left of a strand from one side of the square to another, inside a box. */
  function partsIn(
    [left, top, right, bottom]: readonly [number, number, number, number],
    start: StrandSpec['start'],
    corners: readonly Point<'tile'>[],
    end: StrandSpec['end'],
  ): readonly (StrandPart | undefined)[] {
    const strands = placeStrands(SQUARE, [{ start, end, path: { kind: 'absolute', points: corners } }]);
    const hull = convexHull<'group'>([at(left, top), at(right, top), at(right, bottom), at(left, bottom)]);
    return cropStrands(strands, SQUARE, identity(), hull).map(({ part }) => part);
  }

  test('goes by length, from the start of the strand', () => {
    const bent = [on('left'), [at(0, 0)], on('bottom')] as const;
    expect(partsIn([-25, -50, 50, 30], ...bent)).toEqual([[0.25, 0.8]]);
    // The strand is all there, although the box cuts through the tile.
    expect(partsIn([-50, -10, 50, 50], ...bent)).toEqual([undefined]);
  });

  test('is right where a strand goes back along itself', () => {
    // It runs 51 px down to (10, 0) and 9 px back up, only slightly to the left. Then it leaves the box less than
    // a pixel after the next corner, which is left out, and comes back from the left.
    const corners = [at(10, 0), at(8.5, -9), at(0, -4)];
    const [spike, rest] = partsIn([8, -50, 50, 50], on('top'), corners, on('right', 0.54));
    const lengths = [Math.hypot(10, 50), Math.hypot(1.5, 9), Math.hypot(8.5, 5), 50] as const;
    const all = lengths[0] + lengths[1] + lengths[2] + lengths[3];
    expect(spike?.[0]).toBeCloseTo((0.8 * lengths[0]) / all, 5);
    expect(spike?.[1]).toBeCloseTo((lengths[0] + lengths[1] + (0.5 / 8.5) * lengths[2]) / all, 5);
    expect(rest?.[0]).toBeCloseTo((all - 42) / all, 5);
    expect(rest?.[1]).toBe(1);
  });

  test('is all of a strand without length, which can be painted like any other', () => {
    // At less than 30 degrees, no strand of this star gets away from the edge where it starts.
    const start = uncropped('starter/hexagons');
    const flat = { kind: 'star', angle: degrees(25), depth: 1 } as const;
    const motifs = start.palette.map(({ id }) => ({ def: id, motif: flat }));
    const design = cropped(mustRun(start, { kind: 'setMotifs', motifs }, idSource('new')), [0, 15, 30]);
    const traced = trace(design);
    const lengths = traced.flatMap((group) => group.strips.flatMap((strip) => strip.lengths.flat(2)));
    expect(lengths.length).toBeGreaterThan(0);
    expect(new Set(lengths)).toEqual(new Set([0]));
    const { design: red, paint } = painted(design, traced, [0]);
    expect(paint.size).toBe(lengths.length);
    expect(paintOf(red, traced)).toEqual(paint);
  });

  test('has to be on the strand', () => {
    const { design } = painted(uncropped('starter/hexagons'), trace(uncropped('starter/hexagons')), [0]);
    const [color] = design.colors;
    const [strand] = color?.strips[0] ?? [];
    if (!color || !strand) throw new Error('Nothing is painted');
    for (const part of [
      [-0.1, 0.5],
      [0.6, 0.5],
      [0.5, 1.1],
      [Number.NaN, 1],
    ] as const) {
      const colors = [{ ...color, strips: [[{ ...strand, part }]] }];
      expect(validateDesign({ ...design, colors })).toHaveLength(1);
      expect(run(design, { kind: 'setColors', colors }, idSource('new')).ok).toBe(false);
    }
  });
});
