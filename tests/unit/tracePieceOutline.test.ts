import { describe, expect, test } from 'vitest';
import { contains } from '../../src/core/geometry/polygon.ts';
import { widen } from '../../src/core/trace/clipper.ts';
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
  const outline = pieceOutliner(5).outline({
    line: line([0, 0], [50, 0]),
    coversStart: false,
    coversEnd: false,
    startCovers: [cover],
    endCovers: [],
  });
  expect(outlineDistance(outline, [[0, -5, 50, -5, 50, 5, 5, 5, 5, 0, 0, 0]])).toBeLessThan(0.001);
});

describe('two strips that cross twice in a row', () => {
  // The gap between them is a triangle, which closes at a width of 16.57 px.
  const level = line([30, 0], [70, 0], [110, 0]);
  const bent = line([10, 20], [30, 0], [50, -20], [70, 0]);

  test.each([1, 5, 10, 16, 16.5, 17, 20, 30])(
    'have no holes and cover each other once: %d px wide',
    (width) => {
      const draw = pieceOutliner(width / 2).outline;
      const plain = { coversStart: false, coversEnd: false, startCovers: [], endCovers: [] };
      const drawn = [
        draw({ ...plain, line: level, startCovers: [bent] }),
        draw({ ...plain, line: bent, endCovers: [level] }),
      ];
      const inFull = [level, bent].map((middle) => widen([middle], width / 2));
      const isIn = (region: (typeof drawn)[number], x: number, y: number) =>
        region.some((polygon) => contains(polygon, { x, y }));
      const wrong: XY[] = [];
      for (let x = 0.37; x < 120; x += 0.7) {
        for (let y = -45.31; y < 40; y += 0.7) {
          const visible = drawn.filter((region) => isIn(region, x, y)).length;
          if (visible !== (inFull.some((region) => isIn(region, x, y)) ? 1 : 0)) wrong.push([x, y]);
        }
      }
      expect(wrong).toEqual([]);
      // The bent one passes over at the left crossing, and the level one at the right crossing.
      expect(drawn.map((region) => [isIn(region, 30.1, 0.1), isIn(region, 69.9, 0.1)])).toEqual([
        [false, true],
        [true, false],
      ]);
    },
  );
});

test('a strip that ends with a piece of length 0, which cropping can leave, sticks out nowhere', () => {
  const end: StripPoint = { kind: 'corner', at: { x: 3, y: 4 } };
  const [start, , ...rest] = extendSections([[end, end]], { start: true, end: true }, 0.3);
  expect(rest).toHaveLength(1);
  expect([start, ...rest].flat().map((point) => point?.at)).toEqual([end.at, end.at, end.at, end.at]);
});
