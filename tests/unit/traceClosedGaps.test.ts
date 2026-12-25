// Wide strips close the gaps between them. A gap that has closed stays closed, and its strips meet in the middle.
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { contains, signedArea } from '../../src/core/geometry/polygon.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { SETTING_RANGES } from '../../src/core/model/settings.ts';
import { centersOf } from '../../src/core/trace/gapCenter.ts';
import type { Gap } from '../../src/core/trace/gaps.ts';
import { outlineStrips, piecesOf } from '../../src/core/trace/outline.ts';
import { halfWidthFor } from '../../src/core/trace/pieceOutline.ts';
import type { StripOutline } from '../../src/core/trace/strip.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { openCorpus } from '../support/compare.ts';
import type { XY } from '../support/recordings.ts';

type At = Point<'group'>;
const line = (...points: readonly XY[]): readonly At[] => points.map(([x, y]) => ({ x, y }));
const linesOf = ({ sides }: Gap) => sides.map((side) => side.line);

const gapsIn = (design: Design): readonly Gap[] =>
  traceDesign(design).flatMap((group) => piecesOf(design, group).gaps.map(({ gap }) => gap));

const withWidth = (design: Design, thickness: number): Design => ({
  ...design,
  settings: { ...design.settings, thickness },
});

/** The width at which the first gap between three or more strips closes. */
function firstToClose(design: Design): number {
  const radii = gapsIn(design).flatMap((gap) => {
    const largest = Math.max(...centersOf(linesOf(gap), 50).map(({ radius }) => radius));
    return Number.isFinite(largest) ? [largest] : [];
  });
  return 2 * Math.min(...radii) - 2 * halfWidthFor(0);
}

describe('where a gap closes', () => {
  test('is the middle of the circle that touches three sides', () => {
    const [center, ...others] = centersOf(
      [line([0, 0], [4, 0]), line([4, 0], [0, 3]), line([0, 3], [0, 0])],
      5,
    );
    expect(others).toEqual([]);
    expect(center?.radius).toBeCloseTo(1);
    expect(distance(center?.at ?? { x: 0, y: 0 }, { x: 1, y: 1 })).toBeLessThan(1e-6);
    expect(center?.closers.map(({ side }) => side)).toEqual([0, 1, 2]);
  });

  test('is halfway along between parallel strips, in either direction round', () => {
    const sides = [
      line([0, 0], [10, 0]),
      line([10, 0], [10, 4]),
      line([10, 4], [0, 4]),
      line([0, 4], [0, 0]),
    ];
    for (const round of [sides, sides.toReversed().map((side) => side.toReversed())]) {
      const centers = centersOf(round, 5);
      expect(centers).toHaveLength(1);
      expect(centers[0]?.at.x).toBeCloseTo(5);
      expect(centers[0]?.at.y).toBeCloseTo(2);
      expect(centers[0]?.radius).toBeCloseTo(2);
    }
  });

  test('can be in several places if strips bend into it, each with a size of its own', () => {
    // Two strips point at each other in the middle, 2 px apart, and leave a wide part on the left and on the right.
    const sides = [
      line([0, 0], [10, 4], [20, 0]),
      line([20, 0], [20, 10]),
      line([20, 10], [10, 6], [0, 10]),
      line([0, 10], [0, 0]),
    ];
    const centers = centersOf(sides, 10).toSorted((a, b) => a.at.x - b.at.x);
    expect(centers).toHaveLength(2);
    expect((centers[0]?.at.x ?? 0) + (centers[1]?.at.x ?? 0)).toBeCloseTo(20);
    expect(centers.every(({ at }) => Math.abs(at.y - 5) < 1e-6)).toBe(true);
    expect(centersOf(sides, 2)).toEqual([]);
  });
});

test.each([
  ['gallery/festival', { 3: 192, 4: 144, 5: 64, 6: 16, 8: 4, 12: 5 }],
  ['gallery/whirlpool', { 3: 88, 4: 548, 5: 8, 6: 8, 12: 1, 16: 4 }],
  ['gallery/rampart', { 3: 336, 5: 89, 12: 24 }],
])('%s has all gaps between three or more strips', (name, expected) => {
  const counts: Record<number, number> = {};
  for (const { sides } of gapsIn(openCorpus(name).design))
    counts[sides.length] = (counts[sides.length] ?? 0) + 1;
  expect(counts).toEqual(expected);
});

/** The parts of the outlines near a gap. Looking only at those makes these tests ten times as fast. */
function outlinesNear(outlines: readonly StripOutline[], gap: Gap): readonly StripOutline[] {
  const around = boxAround(linesOf(gap).flat());
  return outlines.map((outline) => outline.filter((polygon) => overlap(boxAround(polygon), around)));
}

function boxAround(points: readonly At[]) {
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

const overlap = (a: ReturnType<typeof boxAround>, b: ReturnType<typeof boxAround>): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** By the non-zero rule, like the app fills outlines. */
const isDrawn = (outline: StripOutline, at: At): boolean =>
  outline.reduce(
    (sum, polygon) => (contains(polygon, at) ? sum + Math.sign(signedArea(polygon)) : sum),
    0,
  ) !== 0;

/** Points of a gap that a strip should cover, away from the borders of strips. */
function coveredPoints(gap: Gap, halfWidth: number): readonly At[] {
  const lines = linesOf(gap);
  const polygon = lines.flatMap((points) => points.slice(0, -1));
  const [xs, ys] = [polygon.map(({ x }) => x), polygon.map(({ y }) => y)];
  const points: At[] = [];
  const step = 1.3;
  for (let x = Math.min(...xs) + 0.21; x < Math.max(...xs); x += step) {
    for (let y = Math.min(...ys) + 0.17; y < Math.max(...ys); y += step) {
      const isCovered = lines.some((side) =>
        side
          .slice(1)
          .some((to, i) => distanceToSegment({ x, y }, [defined(side[i], 'point'), to]) < halfWidth - 0.05),
      );
      if (isCovered && contains(polygon, { x, y })) points.push({ x, y });
    }
  }
  return points;
}

describe('wide strips leave no hole in a gap', () => {
  test.each([
    'gallery/festival',
    'gallery/whirlpool',
    'gallery/royalty',
    'gallery/nebula',
    'gallery/opt',
    'gallery/brimstone',
    'gallery/kaleidoscope',
    'gallery/estuary',
    'starter/heptagonal',
  ])('%s', (name) => {
    const { design } = openCorpus(name);
    const first = firstToClose(design);
    const { max } = SETTING_RANGES.thickness;
    for (const width of new Set([first + 0.1, first * 1.3, max].map((one) => Math.min(one, max)))) {
      const wide = withWidth(design, width);
      const halfWidth = halfWidthFor(width);
      for (const group of traceDesign(wide)) {
        const outlines = outlineStrips(wide, group);
        // Nothing too small to be seen, whose outline would be a black dot.
        expect(Math.min(...outlines.flat().map((polygon) => Math.abs(signedArea(polygon))))).toBeGreaterThan(
          0.01,
        );
        const closed = piecesOf(wide, group)
          .gaps.map(({ gap }) => gap)
          .filter((gap) => centersOf(linesOf(gap), halfWidth).length > 0)
          .slice(0, 60);
        const holes = closed.flatMap((gap) => {
          const near = outlinesNear(outlines, gap);
          return coveredPoints(gap, halfWidth).filter((at) => !near.some((outline) => isDrawn(outline, at)));
        });
        expect(holes, `${width.toFixed(1)} px`).toEqual([]);
      }
    }
  });
});

test('all strips around a closed gap meet in its middle', () => {
  const { design } = openCorpus('gallery/festival');
  const wide = withWidth(design, 14);
  const [group] = traceDesign(wide);
  const outlines = outlineStrips(wide, defined(group, 'group'));
  const closed = piecesOf(wide, defined(group, 'group')).gaps.flatMap(({ gap, pieces }) =>
    centersOf(linesOf(gap), halfWidthFor(14))
      .filter(({ closers }) => closers.length === 3)
      .map(({ at, closers }) => ({
        at,
        strips: closers.map(({ side }) => defined(pieces[side], 'piece').strip),
      })),
  );
  expect(closed.length).toBeGreaterThan(60);
  for (const { at, strips } of closed) {
    const around = Array.from({ length: 24 }, (_, i) => {
      const angle = (2 * Math.PI * (i + 0.3)) / 24;
      const beside = { x: at.x + 0.15 * Math.cos(angle), y: at.y + 0.15 * Math.sin(angle) };
      return outlines.flatMap((outline, strip) => (isDrawn(outline, beside) ? [strip] : []));
    });
    expect(around.every((visible) => visible.length === 1)).toBe(true);
    expect(new Set(around.flat())).toEqual(new Set(strips));
  }
});
