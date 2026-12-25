import { expect, test } from 'vitest';
import { pieceOutliner } from '../../src/core/trace/pieceOutline.ts';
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
