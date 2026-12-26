// Wide strips meet between their crossings. `docs/strip-drawing.md` has the two principles that these tests are about.
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import { widen } from '../../src/core/trace/clipper.ts';
import type { Gap, Side } from '../../src/core/trace/gaps.ts';
import {
  closingWidths,
  halfWidthFor,
  outlinePieces,
  outlineStrips,
  piecesOf,
  type StripPieces,
} from '../../src/core/trace/outline.ts';
import type { StripOutline, TracedGroup } from '../../src/core/trace/strip.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { type Edge, type Mark, Wavefront } from '../../src/core/trace/wavefront.ts';
import { openCorpus } from '../support/compare.ts';
import { jumpsOf, lineOf, lookAt, steps, withWidth } from '../support/drawnStrips.ts';
import { outlinesOneByOne } from '../support/oneByOne.ts';
import type { XY } from '../support/recordings.ts';

type At = Point<'group'>;

/** A closed border. */
function ring(points: readonly XY[]): readonly Edge[] {
  const marks = points.map(([x, y]): Mark => ({ x, y, width: 0 }));
  return marks.map((from, i) => {
    const to = defined(marks[(i + 1) % marks.length], 'corner');
    const length = distance(from, to);
    return { from, to, along: { x: (to.x - from.x) / length, y: (to.y - from.y) / length } };
  });
}

/** Two borders that have closed at the same time can have the same place twice in a row. */
const rounded = (path: readonly At[]): readonly XY[] =>
  path
    .map(({ x, y }): XY => [Number(x.toFixed(3)), Number(y.toFixed(3))])
    .filter((at, i, all) => String(at) !== String(all[i - 1]));

describe('the white area of a gap', () => {
  test('gets smaller from all sides at once, and is gone in the middle of a triangle', () => {
    const edges = ring([
      [0, 0],
      [4, 0],
      [0, 3],
    ]);
    const gap = new Wavefront([edges]);
    expect(rounded(gap.pathOf(defined(edges[0], 'edge'), 0.5))).toEqual([
      [0, 0],
      [0.5, 0.5],
      [2.5, 0.5],
      [4, 0],
    ]);
    expect(gap.closesAt()).toBeCloseTo(1);
  });

  test('keeps what has closed, and goes on in the parts that are left', () => {
    // Two strips point at each other in the middle, 2 px apart, and leave a wide part on the left and on the right.
    const edges = ring([
      [0, 0],
      [10, 4],
      [20, 0],
      [20, 10],
      [10, 6],
      [0, 10],
    ]);
    const gap = new Wavefront([edges]);
    expect(gap.closesAt()).toBeCloseTo(3.385, 3);
    const upTo = (width: number) => rounded(gap.pathOf(defined(edges[0], 'edge'), width));
    const place = 10 / Math.hypot(10, 4);
    expect(upTo(2).slice(-2)).toEqual([
      [10, 5],
      [10, 4],
    ]);
    // They have met at this width, and that place is the same at each larger one.
    expect(gap.pathOf(defined(edges[0], 'edge'), 3).at(-2)?.width).toBeCloseTo(place);
    expect(upTo(3).at(-2)).toEqual([10, 5]);
  });

  test('is halfway along between parallel strips', () => {
    const edges = ring([
      [0, 0],
      [10, 0],
      [10, 4],
      [0, 4],
    ]);
    const gap = new Wavefront([edges]);
    expect(gap.closesAt()).toBeCloseTo(2);
    expect(rounded(gap.pathOf(defined(edges[0], 'edge'), 7))).toEqual([
      [0, 0],
      [2, 2],
      [8, 2],
      [10, 0],
    ]);
  });
});

function open(name: string) {
  const { design } = openCorpus(name);
  const traced = defined(traceDesign(design)[0], 'group');
  const pieces = piecesOf(design, traced);
  const draw = (thickness: number) => outlinePieces(pieces, { thickness });
  return { design, traced, pieces, draw };
}

interface Sample {
  readonly at: At;
  readonly gap: Gap;
  /** How far the next middle line is. */
  readonly away: number;
}

const edgesOf = ({ rings }: Gap): readonly Edge[] => rings.flat().flatMap((side) => side.edges);

/** Points in gaps, a few in each. */
function samplesIn(gaps: readonly Gap[], most: number): readonly Sample[] {
  const every = Math.ceil(gaps.length / most);
  return gaps
    .filter((_, i) => i % every === 0)
    .flatMap((gap) => {
      const edges = edgesOf(gap);
      const corners = edges.map(({ from }) => from);
      const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
      const [left, top] = [Math.min(...xs), Math.min(...ys)];
      const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
      const points = Array.from({ length: 81 }, (_, i) => ({
        x: left + (((i % 9) + 0.37) / 9) * width,
        y: top + ((Math.floor(i / 9) + 0.41) / 9) * height,
      }));
      return points
        .filter((at) => contains(corners, at))
        .map((at) => ({
          at,
          gap,
          away: Math.min(
            ...edges
              .filter(({ from, to }) => from !== to)
              .map(({ from, to }) => distanceToSegment(at, [from, to])),
          ),
        }));
    });
}

/** Strips in full width can lie on a gap from outside: loose ends, and what is next to the open area around the design. */
function isFree({ sides }: StripPieces, width: number): (sample: Sample) => boolean {
  const outside = sides
    .flat()
    .filter(({ gap, twin }) => !gap || !twin.gap)
    .flatMap((side) => widen([lineOf(side)], halfWidthFor(width) + 0.1));
  const paperAt = lookAt([outside]);
  return ({ at }) => paperAt(at).length === 0;
}

const show = ({ at }: Sample, ...more: readonly unknown[]): string =>
  [`${at.x.toFixed(1)}, ${at.y.toFixed(1)}`, ...more].join(' ');

const stripsAround = ({ rings }: Gap): ReadonlySet<number> => new Set(rings.flat().map(({ strip }) => strip));

/** Whether two strips cross at a corner of a gap. The border over a crossing still moves with the gaps on its other side. */
const crossAt = ({ rings }: Gap, one: number | undefined, other: number | undefined): boolean =>
  rings
    .flat()
    .some(
      ({ strip, after }) =>
        (strip === one && after.strip === other) || (strip === other && after.strip === one),
    );

const DESIGNS = [
  'gallery/festival',
  'gallery/whirlpool',
  'gallery/lucky_7',
  'gallery/brimstone',
  'starter/18filler',
  'starter/848',
  'starter/heptagonal',
];

describe.each(DESIGNS)('%s', (name) => {
  const { draw, pieces } = open(name);
  const samples = samplesIn(pieces.gaps, 50);

  test('each place in a gap that strips have come to shows one of those around the gap', () => {
    for (const width of [4, 8, 12, 15, 16.5, 18, 19.5, 22, 30]) {
      const visibleAt = lookAt(draw(width));
      const wrong = samples.filter(isFree(pieces, width)).filter(({ at, gap, away }) => {
        const visible = visibleAt(at);
        const isCovered = away < halfWidthFor(width) - 0.05;
        const isRight = visible.length === (isCovered ? 1 : visible.length) && visible.length <= 1;
        return !isRight || visible.some((strip) => !stripsAround(gap).has(strip));
      });
      expect(wrong.map((sample) => show(sample, width))).toEqual([]);
    }
  });

  test('what has closed stays', () => {
    const widths = [8, 12, 15, 17.5, 20, 25, 30];
    const drawings = widths.map((width) => ({
      width,
      visibleAt: lookAt(draw(width)),
      isFree: isFree(pieces, width),
    }));
    const wrong = samples.flatMap((sample) => {
      const { gap, at } = sample;
      const closed = gap.wavefront.closesAt();
      const shown = drawings.flatMap(({ width, visibleAt, isFree }) =>
        closed !== null && closed < halfWidthFor(width) && isFree(sample) ? [visibleAt(at)[0]] : [],
      );
      const isSame = shown.every((strip) => strip === shown[0] || crossAt(gap, strip, shown[0]));
      return isSame ? [] : [show(sample, ...shown)];
    });
    expect(wrong).toEqual([]);
  });

  test('the drawing for a width is the same after other widths', () => {
    const once = open(name).draw(15);
    for (const width of [30, 3, 14.95, 22]) draw(width);
    expect(draw(15)).toEqual(once);
  });
});

test.each(['gallery/festival', 'starter/848', 'starter/heptagonal', 'starter/57'])(
  '%s never changes at once while the width grows',
  { timeout: 60_000 },
  (name) => {
    expect(jumpsOf(open(name).draw, steps(1, 30, 1.45))).toEqual([]);
  },
);

/** Where a strip goes straight on under another one that does so as well, with their corners in the gaps on both sides. */
function straightEnds({ sides }: StripPieces, halfWidth: number) {
  const cornerOf = (side: Side, after: Side): At => {
    const pathsOf = ({ edges, gap }: Side) =>
      edges.flatMap((edge) => defined(gap, 'gap').wavefront.pathOf(edge, halfWidth));
    const others = new Set(pathsOf(after));
    // From the crossing on, up to where the gap was the widest between the two.
    const way = pathsOf(side).toReversed();
    const end = way.findIndex((mark, i) => !others.has(mark) || mark.width < (way[i - 1]?.width ?? 0));
    return defined(way[Math.max(0, end - 1)], 'corner');
  };
  const isStraight = ({ edges, onward }: Side): boolean => {
    const [last, next] = [defined(edges.at(-1), 'edge').along, defined(onward?.edges[0], 'edge').along];
    return Math.abs(last.x * next.y - last.y * next.x) < 1e-6;
  };
  const hasClosed = (gap: Gap | null | undefined): boolean =>
    (gap?.wavefront.closesAt() ?? halfWidth) < halfWidth;
  /** Whether a point is right beside an edge. If it is near one of its ends, the border has the bend there. */
  const isBeside = (at: At, edge: Edge | undefined): boolean => {
    const { from, to, along } = defined(edge, 'edge');
    const far = (at.x - from.x) * along.x + (at.y - from.y) * along.y;
    return far > 2 && far < distance(from, to) - 2;
  };
  return sides.flat().flatMap((there) =>
    [there, there.twin].flatMap((side) => {
      const { crossing } = side.to;
      const { twin, after, onward } = side;
      const isUnder = crossing?.under === side || crossing?.under.twin === onward;
      const isInside = [side, twin, onward, onward?.twin].every((one) => hasClosed(one?.gap));
      if (!crossing?.over.onward || !isUnder || !isInside || !isStraight(side) || !isStraight(crossing.over))
        return [];
      const [one, other] = [cornerOf(side, after), cornerOf(twin.before, twin)];
      const last = side.edges.at(-1);
      const areBeside = isBeside(one, last) && isBeside(other, last);
      const isLong = isBeside(one, after.edges[0]) && isBeside(other, twin.before.edges.at(-1));
      return areBeside && isLong ? [{ strip: side.strip, corners: [one, other] as const }] : [];
    }),
  );
}

/** Whether an outline leads straight from one point to another. */
const hasLine = (outline: StripOutline, [one, other]: readonly [At, At]): boolean =>
  outline.some((polygon) => {
    const at = [one, other].map((point) => polygon.findIndex((corner) => distance(corner, point) < 0.02));
    const apart = Math.abs(defined(at[0], 'position') - defined(at[1], 'position'));
    return !at.includes(-1) && (apart === 1 || apart === polygon.length - 1);
  });

test('over a crossing between closed gaps, the border runs straight from corner to corner', () => {
  let found = 0;
  const bent = DESIGNS.flatMap((name) => {
    const { draw, pieces } = open(name);
    return [12, 15, 17, 19, 24].flatMap((width) => {
      const outlines = draw(width);
      const ends = straightEnds(pieces, halfWidthFor(width));
      found += ends.length;
      // The strip below ends at this border.
      return ends
        .filter(({ strip, corners }) => !hasLine(defined(outlines[strip], 'outline'), corners))
        .map(({ strip, corners }) => `${name}, ${width} px, strip ${strip}: ${rounded(corners)}`);
    });
  });
  expect(bent).toEqual([]);
  expect(found).toBeGreaterThan(500);
});

test.each(['starter/hexagons', 'starter/848', 'gallery/royalty', 'gallery/opt_ii', 'gallery/undergrowth'])(
  '%s shows each strip in its full width until strips meet between their crossings',
  (name) => {
    const { design, traced, pieces, draw } = open(name);
    const [first] = closingWidths(pieces);
    const samples = samplesIn(pieces.gaps, 80);
    for (const width of [0.4, 0.7, 0.95].map(
      (part) => part * Math.min(defined(first, 'closing width'), 12.5),
    )) {
      const alone = lookAt(outlinesOneByOne(withWidth(design, width), traced));
      const visibleAt = lookAt(draw(width));
      const wrong = samples.filter(({ at }) => String(visibleAt(at)) !== String(alone(at)));
      expect(wrong.length / samples.length, `${width.toFixed(1)} px`).toBeLessThan(0.002);
    }
  },
);

/** Points close to where strips have met in a gap. */
function samplesAtCorners(gaps: readonly Gap[], width: number): readonly Sample[] {
  const halfWidth = halfWidthFor(width);
  return gaps
    .filter((_, i) => i % 3 === 0)
    .flatMap((gap) => {
      const edges = edgesOf(gap);
      const corners = edges.map(({ from }) => from);
      const marks = new Set(edges.flatMap((edge) => gap.wavefront.pathOf(edge, halfWidth)));
      return [...marks]
        .filter((mark) => mark.width > 0.5)
        .flatMap(({ x, y }) =>
          Array.from({ length: 14 }, (_, i) => {
            const [angle, far] = [0.3 + (2 * Math.PI * i) / 7, i < 7 ? 0.3 : 0.9];
            return { x: x + far * Math.cos(angle), y: y + far * Math.sin(angle) };
          }),
        )
        .filter((at) => contains(corners, at))
        .map((at) => ({ at, gap, away: 0 }));
    });
}

test.each(['starter/altair', 'starter/6434', 'gallery/royalty', 'gallery/fireworks_ii', 'starter/4612'])(
  '%s has no flaps where strips meet',
  (name) => {
    const { draw, pieces } = open(name);
    for (const width of [15, 17.5, 22, 30]) {
      const visibleAt = lookAt(draw(width));
      const wrong = samplesAtCorners(pieces.gaps, width)
        .filter(isFree(pieces, width))
        .filter(({ at, gap }) => {
          const visible = visibleAt(at);
          return visible.length > 1 || visible.some((strip) => !stripsAround(gap).has(strip));
        });
      expect(wrong.map((sample) => show(sample, width))).toEqual([]);
    }
  },
);

test('the order of strips plays no role in a gap', () => {
  const { design, traced, draw, pieces } = open('gallery/festival');
  const turned: TracedGroup = { ...traced, strips: traced.strips.toReversed() };
  for (const width of [6, 14, 17, 25]) {
    const visibleAt = lookAt(draw(width));
    const turnedAt = lookAt(outlineStrips(withWidth(design, width), turned));
    const wrong = samplesIn(pieces.gaps, 80)
      .filter(isFree(pieces, width))
      .filter(({ at }) => {
        const [strip] = turnedAt(at);
        return visibleAt(at)[0] !== (strip === undefined ? undefined : traced.strips.length - 1 - strip);
      });
    expect(wrong.map((sample) => show(sample, width))).toEqual([]);
  }
});

describe('the closing width', () => {
  test.each([
    // Squares with a side of 50 px, where each strip crosses an edge at 22.5 degrees.
    ['starter/squares', 18.93, 17],
    ['starter/hexagons', 12.74, 55],
    ['gallery/festival', 12.59, 425],
    ['gallery/whirlpool', 5.99, 665],
    ['gallery/lucky_7', 10.32, 485],
  ])('of %s', (name, first, gaps) => {
    const widths = closingWidths(open(name).pieces);
    expect(widths).toHaveLength(gaps);
    expect(widths[0]).toBeCloseTo(first, 1);
    expect(widths.toSorted((a, b) => a - b)).toEqual(widths);
  });

  test('is where nothing white is left of the gap, and no earlier', () => {
    const { pieces, draw } = open('gallery/royalty');
    const [first] = closingWidths(pieces);
    const closing = pieces.gaps.filter(
      ({ wavefront }) => Math.abs(defined(wavefront.closesAt(), 'width') - halfWidthFor(first ?? 0)) < 1e-6,
    );
    expect(closing.length).toBeGreaterThan(0);
    const whiteIn = (width: number) => {
      const visibleAt = lookAt(draw(width));
      return samplesIn(closing, 20).filter(({ at }) => visibleAt(at).length === 0).length;
    };
    expect(whiteIn(defined(first, 'width') + 0.01)).toBe(0);
    expect(whiteIn(defined(first, 'width') * 0.7)).toBeGreaterThan(0);
  });
});
