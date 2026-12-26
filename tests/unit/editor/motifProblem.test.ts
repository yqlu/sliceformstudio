import { describe, expect, test } from 'vitest';
import { defined, degrees, tileDefId } from '../../../src/core/brand.ts';
import { shapeEdges } from '../../../src/core/model/shape.ts';
import type { CustomTemplate, Motif, TileDef, TileShape } from '../../../src/core/model/tile.ts';
import type { WhyEmpty } from '../../../src/core/pattern/fill.ts';
import { firstTemplate } from '../../../src/core/pattern/newTemplate.ts';
import { defaultMotif, offeredMotifs } from '../../../src/core/pattern/parameters.ts';
import { typedPairs } from '../../../src/core/pattern/typedEdges.ts';
import { typedTileDef } from '../../../src/core/typed/newTileDef.ts';
import {
  draftMessage,
  inferredMessages,
  problemMessage,
  typedPairsMessage,
} from '../../../src/editor/motif/messages.ts';
import { problemOf } from '../../../src/editor/motif/problem.ts';
import { idSource } from '../../support/compare.ts';
import { generateStrands } from '../../support/drawn.ts';

const tile = (shape: TileShape, motif: Motif): TileDef => ({ id: tileDefId('tile'), shape, motif });
const regular = (sides: number): TileShape => ({ kind: 'regular', sides });
const DART = (() => {
  const made = typedTileDef({ lengths: 'phi, 1, 1, phi', angles: '36, 216, 36, 72' }, idSource());
  if (!made.ok) throw new Error('No dart');
  return made.value.shape;
})();
const messageFor = (def: TileDef) => {
  const patterns = def.motif.kind === 'custom' ? def.motif.templates.length : 0;
  return problemMessage(defined(problemOf(def), 'problem'), patterns);
};
/** Whole sentences, without words that only a programmer knows. */
const expectPlain = (message: string) => {
  expect(message).toMatch(/^[\p{Lu}\d].*\.$/u);
  expect(message).not.toMatch(/undefined|null|NaN|\[object|json|polygon|template/i);
};

test('all motifs can be drawn as they are when they are chosen, but one', () => {
  const problems = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18].flatMap((sides) =>
    offeredMotifs(regular(sides), { infer: true }).flatMap((kind) => {
      const problem = problemOf(tile(regular(sides), defaultMotif(kind, regular(sides))));
      return problem ? [`${kind} on ${sides} sides ${problem.kind}`] : [];
    }),
  );
  expect(problems).toEqual(['extendedRosette on 3 sides leavesTile']);
});

describe('a motif that can’t be drawn', () => {
  test.each<[string, TileDef, RegExp, number | null]>([
    [
      'Hankin at 90 degrees',
      tile(regular(8), { kind: 'hankin', angle: degrees(90), offset: 0 }),
      /never meet another one, so the tile stays empty\. The nearest angle that works is 89\.5°/,
      89.5,
    ],
    [
      'an extended rosette with no room',
      tile(regular(4), { kind: 'extendedRosette', angle: degrees(50), depth: 2 }),
      /no room for the rosette, so the tile stays empty\. The nearest angle that works is 55\.5°/,
      55.5,
    ],
    [
      'an extended rosette that is too large',
      tile(regular(6), { kind: 'extendedRosette', angle: degrees(30), depth: 2 }),
      /red strands leave the tile\. The nearest angle that works is 34°/,
      34,
    ],
    [
      'Hankin with strands that start at the corners of a dart',
      tile(DART, { kind: 'hankin', angle: degrees(45), offset: 0.5 }),
      /so the tile stays empty\. Change the offset\./,
      null,
    ],
    [
      'a star with half a depth, as a file can have it',
      tile(regular(8), { kind: 'star', angle: degrees(60), depth: 0.5 }),
      /with these values, so the tile stays empty\. Change the depth\./,
      null,
    ],
  ])('%s', (_, def, words, nearest) => {
    expect(problemOf(def)).toMatchObject({ nearestAngle: nearest });
    expect(messageFor(def)).toMatch(words);
    expectPlain(messageFor(def));
    if (nearest === null) return;
    const { motif } = def;
    if (!('angle' in motif)) throw new Error('No angle');
    expect(problemOf({ ...def, motif: { ...motif, angle: degrees(nearest) } })).toBeNull();
  });

  test('a Custom one says which patterns to change', () => {
    const shape = regular(6);
    const good = firstTemplate(shape);
    const bad: CustomTemplate = { ...good, symmetry: 'none', controlPoints: [{ x: 0, y: -0.2 }] };
    const custom = (...templates: readonly CustomTemplate[]) => tile(shape, { kind: 'custom', templates });
    expect(problemOf(custom(good, good))).toBeNull();
    expect(problemOf(custom(good, bad, good, bad))).toMatchObject({ templates: [1, 3] });
    expect(messageFor(custom(bad))).toMatch(/^The red strands leave the tile\. Move their control points/);
    expect(messageFor(custom(good, bad))).toMatch(/^The red strands of pattern 2 leave the tile/);
    expect(messageFor(custom(bad, good, bad))).toMatch(/^The red strands of patterns 1 and 3 leave/);
    expect(messageFor(custom(bad, bad, bad))).toMatch(/^The red strands of patterns 1, 2, 3 leave/);
    expectPlain(messageFor(custom(good, bad)));
  });

  test('no problem is a tile that is meant to be empty', () => {
    for (const motif of [{ kind: 'none' }, { kind: 'custom', templates: [] }] as const) {
      expect(generateStrands(tile(regular(5), motif))).toEqual([]);
      expect(problemOf(tile(regular(5), motif))).toBeNull();
    }
    expect(problemOf(tile(regular(5), { kind: 'infer' }))).toBeNull();
  });
});

describe('a typed list of edges', () => {
  test.each([
    ['', /can’t be read/],
    ['0,1', /can’t be read\. Write it like \[\[0,1\],\[2,3\]\]/],
    ['5', /can’t be read/],
    ['[]', /is empty/],
    ['[[0,1],[2]]', /Entry 2 isn’t a pair/],
    ['[[0,1],3]', /Entry 2 isn’t a pair/],
    ['[[0,1.5]]', /Entry 1 needs two whole numbers.* from 0 to 5/],
    ['[["a","b"]]', /Entry 1 needs two whole numbers/],
  ])('%s', (text, words) => {
    const { length } = shapeEdges(regular(6));
    const read = typedPairs(text, length);
    if (read.ok) throw new Error('This list can be read');
    expect(typedPairsMessage(read.error, length)).toMatch(words);
    expectPlain(typedPairsMessage(read.error, length));
  });
});

test('how many copies stay empty', () => {
  const messages = (all: number, empty: Partial<Record<WhyEmpty, number>> = {}) => {
    const counts = new Map(Object.entries(empty) as [WhyEmpty, number][]);
    const said = inferredMessages({ all, empty: counts, example: [] });
    for (const message of said) expectPlain(message);
    return said;
  };
  expect(messages(0)).toEqual([expect.stringContaining('no copy of this tile on the canvas')]);
  expect(messages(5)).toEqual([]);
  expect(messages(9, { noPairs: 2, noStrands: 1, leavesTile: 3, onEachOther: 1 })).toEqual([
    '2 of 9 copies stay empty, because the strands around them can’t be paired up. Change the motifs next to them.',
    '1 of 9 copies stays empty, because no strands lead to it. Join it to tiles that have some.',
    '3 of 9 copies stay empty, because strands that continue those around them would leave the tile. Change the motifs next to them.',
    '1 of 9 copies stays empty, because two strands would run in the same place. Change the motifs next to it.',
  ]);
  expect(messages(1, { noPairs: 1 })).toEqual([expect.stringMatching(/^The copy on the canvas stays empty/)]);
});

test('what became of a draft is said in plain words', () => {
  for (const outcome of ['applied', 'closed', 'leavesTile', 'cannotApply', 'deleted'] as const) {
    expectPlain(draftMessage(outcome, 'Decagon'));
    expect(draftMessage(outcome, 'Decagon')).toMatch(/the decagon/i);
  }
});
