import { expect, test } from 'vitest';
import { edgeIndex, tileDefId } from '../../src/core/brand.ts';
import { sortedBy } from '../../src/core/geometry/numeric.ts';
import type { CustomTemplate } from '../../src/core/model/tile.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { edgeEnds, matchStrands } from '../../src/core/pattern/strand.ts';

// The order of the strand ends on an edge decides how strips and inferred strands are numbered. The orders
// expected here are those that polygonAddPatternMetadata in public/js/patternModel.js gives for the same tile,
// except that it lists a strand only once on an edge.

const template = (pairs: readonly [number, number][], offset: number, flipped: boolean): CustomTemplate => ({
  edges: {
    kind: 'manual',
    pairs: pairs.map(([start, end]) => ({ start: edgeIndex(start, 4), end: edgeIndex(end, 4), flipped })),
  },
  startOffset: offset,
  endOffset: 0,
  symmetry: 'none',
  controlPoints: [],
});
const strandsOf = (...templates: readonly CustomTemplate[]) =>
  generateStrands({
    id: tileDefId('tile'),
    shape: { kind: 'regular', sides: 4 },
    motif: { kind: 'custom', templates },
  });
const endsOnFirstEdge = (...templates: readonly CustomTemplate[]): readonly number[] =>
  edgeEnds(strandsOf(...templates), 4)[0]?.map((end) => end.strand) ?? [];

test('a flipped strand and a plain one at the same spot are listed by the last bit of their position', () => {
  // Flipping 0.7 gives 1 - 0.7 = 0.30000000000000004, and the other strand starts at 0.3. By angle alone, the
  // flipped one would come first.
  expect(endsOnFirstEdge(template([[0, 1]], 0.2, true), template([[0, 3]], -0.2, false))).toEqual([1, 0]);
});

test('a strand of length 0 has no angle and is listed last at its spot, with both ends', () => {
  // Strand 1 goes nowhere. The others are listed by angle: strand 2 leaves the edge at 45 degrees and strand
  // 0 at 135.
  const pairs: readonly [number, number][] = [
    [0, 3],
    [0, 0],
    [0, 1],
  ];
  expect(endsOnFirstEdge(template(pairs, 0, false))).toEqual([2, 0, 1, 1]);
});

test('strands are found again in another list, each one once, whichever way round they run', () => {
  const [side, across, back] = [
    template([[0, 1]], 0, false),
    template([[0, 2]], 0, false),
    template([[1, 0]], 0, false),
  ];
  const wanted = strandsOf(side, side, across);
  expect(matchStrands(wanted, strandsOf(across, back, side))).toEqual([1, 2, 0]);
  // The second copy of a strand has no place left.
  expect(matchStrands(wanted, strandsOf(back, across))).toEqual([0, null, 1]);
});

test('sorting keeps the order of equal keys and puts NaN last', () => {
  const items = [
    [2, 'a'],
    [Number.NaN, 'b'],
    [1, 'c'],
    [2, 'd'],
    [Number.NaN, 'e'],
    [0, 'f'],
  ] as const;
  expect(sortedBy(items, ([key]) => key).map(([, name]) => name)).toEqual(['f', 'c', 'a', 'd', 'b', 'e']);
});
