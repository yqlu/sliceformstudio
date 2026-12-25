import { expect, test } from 'vitest';
import { pieceOutliner } from '../../src/core/trace/pieceOutline.ts';
import { extendSections, type StripPoint } from '../../src/core/trace/sections.ts';
import type { XY } from '../support/recordings.ts';
import { outlineDistance } from '../support/trace.ts';

const line = (...points: readonly XY[]) => points.map(([x, y]) => ({ x, y }));

test.each([
  ['starts', line([0, 0], [0, 50])],
  ['ends', line([0, 50], [0, 0])],
])('a piece is cut where the one that covers it %s', (_, cover) => {
  // It goes right from (0, 0), and the cover goes down from there. Both are 10 px wide.
  const outline = pieceOutliner(5)({
    line: line([0, 0], [50, 0]),
    coversStart: false,
    coversEnd: false,
    startCovers: [cover],
    endCovers: [],
  });
  expect(outlineDistance(outline, [[0, -5, 50, -5, 50, 5, 5, 5, 5, 0, 0, 0]])).toBeLessThan(0.001);
});

test('a strip that ends with a piece of length 0, which cropping can leave, sticks out nowhere', () => {
  const end: StripPoint = { kind: 'corner', at: { x: 3, y: 4 } };
  const [start, , ...rest] = extendSections([[end, end]], { start: true, end: true }, 0.3);
  expect(rest).toHaveLength(1);
  expect([start, ...rest].flat().map((point) => point?.at)).toEqual([end.at, end.at, end.at, end.at]);
});
