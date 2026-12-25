// Colors belong to strips, but strips are traced anew after every change. These tests change designs at random
// and check which strips have which color afterwards.
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { colorGroupId, defined, degrees, type GroupId, hexColor } from '../../src/core/brand.ts';
import { cropSpots } from '../../src/core/crop/cropPoints.ts';
import { partOf } from '../../src/core/crop/strandPart.ts';
import type { ColorGroup, Design, PaintedStrand } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { findPaintedPieces } from '../../src/core/slfm/paintedPieces.ts';
import { hiddenColors, recolorStrips, strandsOf } from '../../src/core/trace/recolor.ts';
import type { Strip, TracedGroup } from '../../src/core/trace/strip.ts';
import { mustRun, run } from '../support/commands.ts';
import { idSource, openCorpus } from '../support/compare.ts';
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
    return own.length === 0 ? [] : [{ id: colorGroupId(color), color, name: color, strips: own }];
  });
  return { design: mustRun(design, { kind: 'setColors', colors }, idSource('new')), paint };
}

/** Corners anywhere on the design, which mostly makes regions that cut strands. */
function cropped(design: Design, corners: readonly number[]): Design {
  const spots = cropSpots(indexDesign(design));
  const points = corners.map((n) => defined(spots[n % spots.length], 'spot').points[0]);
  return { ...design, crop: { enabled: true, points: [...new Set(points)] } };
}

const anyDesign = fc.constantFrom(...DESIGNS.keys());
const uncropped = (name: string): Design => ({
  ...defined(DESIGNS.get(name), 'design'),
  crop: { enabled: true, points: [] },
});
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
        const traced = trace(design);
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
          findPaintedPieces([{ id: colorGroupId('red'), color, name: 'Red', strips: [listed] }], traced);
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
    const colors = [{ id: colorGroupId('red'), color, name: 'Red', strips: [[{ ...strand, part }]] }];
    expect(recolorStrips(colors, traced).flatMap((found) => found.strips.map((s) => s.strip))).toEqual([
      strip,
    ]);
    // A fifth of the neighbour is enough for it to be painted too.
    const further = [strand.part[0], next[0] + 0.2 * (next[1] - next[0])] as const;
    const reaching = [
      { id: colorGroupId('red'), color, name: 'Red', strips: [[{ ...strand, part: further }]] },
    ];
    expect(recolorStrips(reaching, traced)[0]?.strips).toHaveLength(2);
    checked++;
  }
  expect(checked).toBeGreaterThan(0);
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
        const after = paintOf({ ...saved, crop: start.crop }, whole);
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

  test('and removing the crop gives a strip the color of its larger part', async () => {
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
        for (const group of pieces) {
          for (const strip of group.strips) {
            const color = paint.get(nameOf(group.group, strip.index));
            if (!color) continue;
            for (const { tile, strand, part: [from, to] = [0, 1] } of strandsOf(strip, group)) {
              const name = defined(strips.get(`${tile}/${strand}`), 'strip');
              const own = shares.get(name) ?? new Map<string, number>();
              shares.set(name, own.set(color, (own.get(color) ?? 0) + to - from));
            }
          }
        }
        const after = paintOf({ ...design, crop: start.crop }, whole);
        expect(new Set(after.keys())).toEqual(new Set(shares.keys()));
        for (const [name, own] of shares) {
          const share = own.get(defined(after.get(name), 'color')) ?? 0;
          expect(share).toBeGreaterThan(Math.max(...own.values()) - 0.002);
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

  test('goes by length, from the start of the strand', () => {
    const strand = [at(0, 0), at(30, 0), at(30, 10)];
    expect(partOf([at(10, 0), at(30, 0), at(30, 2)], strand)).toEqual([0.25, 0.8]);
    expect(partOf(strand, strand)).toBeUndefined();
  });

  test('is told apart where a strand crosses itself', () => {
    // It passes (0, 0) twice: 10 px from its start and 10 px before its end. In all it is 60 px long.
    const strand = [at(-10, 0), at(10, 0), at(10, 10), at(0, 10), at(0, -10)];
    expect(partOf([at(0, 0), at(5, 0)], strand)).toEqual([0.166667, 0.25]);
    expect(partOf([at(0, 0), at(0, -10)], strand)).toEqual([0.833333, 1]);
  });

  test('is all of a strand without length, which can be painted like any other', () => {
    expect(partOf([at(3, 3), at(3, 3)], [at(3, 3), at(3, 3)])).toBeUndefined();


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
