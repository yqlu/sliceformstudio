// Wide strips meet between their crossings. `docs/strip-drawing.md` has the two principles that these tests are about.
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { contains, isFilled } from '../../src/core/geometry/polygon.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import type { Face } from '../../src/core/trace/faces.ts';
import { closingWidths, outlinePieces, outlineStrips, piecesOf } from '../../src/core/trace/outline.ts';
import { halfWidthFor } from '../../src/core/trace/pieceOutline.ts';
import type { StripOutline, TracedGroup } from '../../src/core/trace/strip.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { type Edge, type Mark, Wavefront } from '../../src/core/trace/wavefront.ts';
import { openCorpus } from '../support/compare.ts';
import type { XY } from '../support/recordings.ts';
import { outlinesOneByOne } from '../support/traceOutlines.ts';

type At = Point<'group'>;

/** A closed border. `still` has the positions of edges that don't move. */
function ring(points: readonly XY[], still: readonly number[] = []): readonly Edge[] {
  const marks = points.map(([x, y]): Mark => ({ x, y, width: 0 }));
  return marks.map((from, i) => {
    const to = defined(marks[(i + 1) % marks.length], 'corner');
    const length = distance(from, to);
    return {
      from,
      to,
      along: { x: (to.x - from.x) / length, y: (to.y - from.y) / length },
      moves: !still.includes(i),
    };
  });
}

const rounded = (path: readonly At[]): readonly XY[] =>
  path.map(({ x, y }): XY => [Number(x.toFixed(3)), Number(y.toFixed(3))]);

describe('the white area of a gap', () => {
  test('gets smaller from all sides at once, and is gone in the middle of a triangle', () => {
    const edges = ring([
      [0, 0],
      [4, 0],
      [0, 3],
    ]);
    const gap = new Wavefront([edges]);
    expect(gap.reaches(0.5)).toBe(true);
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

  test('has no border that moves at the loose end of a strip', () => {
    const edges = ring(
      [
        [0, 0],
        [10, 0],
        [10, 4],
        [0, 4],
      ],
      [3],
    );
    const path = new Wavefront([edges]).pathOf(defined(edges[3], 'edge'), 0);
    expect(rounded(path)).toEqual([
      [0, 4],
      [0, 0],
    ]);
    const gap = new Wavefront([edges]);
    expect(gap.reaches(1)).toBe(true);
    expect(rounded(gap.pathOf(defined(edges[3], 'edge'), 1))).toEqual([
      [0, 4],
      [0, 3],
      [0, 1],
      [0, 0],
    ]);
  });
});

const withWidth = (design: Design, thickness: number): Design => ({
  ...design,
  settings: { ...design.settings, thickness },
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
  readonly face: Face;
  /** How far the next middle line is. */
  readonly away: number;
}

/** Points in gaps, a few in each. */
function samplesIn(faces: readonly Face[], most: number): readonly Sample[] {
  const gaps = faces.filter(({ isGap }) => isGap);
  const every = Math.ceil(gaps.length / most);
  return gaps
    .filter((_, i) => i % every === 0)
    .flatMap((face) => {
      const edges = face.rings.flat().flatMap((side) => side.edges);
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
          face,
          away: Math.min(...edges.map(({ from, to }) => distanceToSegment(at, [from, to]))),
        }));
    });
}

/** Finds the strips that are drawn at a point. */
function lookAt(outlines: readonly StripOutline[]): (at: At) => readonly number[] {
  const size = 20;
  const cells = new Map<string, Set<number>>();
  outlines.forEach((outline, strip) => {
    for (const polygon of outline) {
      const [xs, ys] = [polygon.map(({ x }) => x / size), polygon.map(({ y }) => y / size)];
      for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x += 1) {
        for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y += 1) {
          const key = `${x} ${y}`;
          const there = cells.get(key) ?? new Set();
          cells.set(key, there.add(strip));
        }
      }
    }
  });
  return (at) =>
    [...(cells.get(`${Math.floor(at.x / size)} ${Math.floor(at.y / size)}`) ?? [])].filter((strip) =>
      isFilled(defined(outlines[strip], 'outline'), at),
    );
}

const show = ({ at }: Sample, ...more: readonly unknown[]): string =>
  [`${at.x.toFixed(1)}, ${at.y.toFixed(1)}`, ...more].join(' ');

const stripsAround = ({ rings }: Face): ReadonlySet<number> =>
  new Set(rings.flat().map(({ strip }) => strip));

/** Whether two strips cross at a corner of a gap. The border over a crossing still moves with the gaps on its other side. */
const crossAt = ({ rings }: Face, one: number | undefined, other: number | undefined): boolean =>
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
  const samples = samplesIn(pieces.faces.all, 50);

  test('each place in a gap that strips have come to shows one of those around the gap', () => {
    for (const width of [4, 8, 12, 15, 22, 30]) {
      const visibleAt = lookAt(draw(width));
      const wrong = samples.filter(({ at, face, away }) => {
        const visible = visibleAt(at);
        const isCovered = away < halfWidthFor(width) - 0.05;
        const isRight = visible.length === (isCovered ? 1 : visible.length) && visible.length <= 1;
        return !isRight || visible.some((strip) => !stripsAround(face).has(strip));
      });
      expect(wrong.map((sample) => show(sample, width))).toEqual([]);
    }
  });

  test('what has closed stays', () => {
    const widths = [8, 12, 15, 20, 25, 30];
    const visibleAt = widths.map((width) => lookAt(draw(width)));
    const wrong = samples.flatMap((sample) => {
      const { face, at } = sample;
      const closed = face.wavefront.closesAt();
      const shown = widths.flatMap((width, i) =>
        closed !== null && closed < halfWidthFor(width) ? [defined(visibleAt[i], 'drawing')(at)[0]] : [],
      );
      const isSame = shown.every((strip) => strip === shown[0] || crossAt(face, strip, shown[0]));
      return isSame ? [] : [show(sample, ...shown)];
    });
    expect(wrong).toEqual([]);
  });

  test('a slightly larger width changes only what is next to a border', () => {
    for (const width of [7, 14.9, 21, 29]) {
      const [before, after] = [draw(width), draw(width + 0.05)];
      const [visibleBefore, visibleAfter] = [lookAt(before), lookAt(after)];
      const wrong = samples.filter(({ at }) => {
        const [one] = visibleBefore(at);
        if (one === visibleAfter(at)[0]) return false;
        const outline = defined(
          (one === undefined ? after : before)[one ?? visibleAfter(at)[0] ?? 0],
          'outline',
        );
        const isNext = outline.some((polygon) =>
          polygon.some((corner, i) => {
            const next = defined(polygon[(i + 1) % polygon.length], 'corner');
            return distanceToSegment(at, [corner, next]) < 0.3;
          }),
        );
        return !isNext;
      });
      expect(wrong.map((sample) => show(sample, width))).toEqual([]);
    }
  });

  test('the drawing for a width is the same after other widths', () => {
    const once = open(name).draw(15);
    for (const width of [30, 3, 14.95, 22]) draw(width);
    expect(draw(15)).toEqual(once);
  });
});

test.each(['starter/hexagons', 'starter/848', 'gallery/royalty', 'gallery/opt_ii', 'gallery/undergrowth'])(
  '%s shows each strip in its full width until strips meet between their crossings',
  (name) => {
    const { design, traced, pieces, draw } = open(name);
    const [first] = closingWidths(pieces);
    const samples = samplesIn(pieces.faces.all, 80);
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
function samplesAtCorners(faces: readonly Face[], width: number): readonly Sample[] {
  const halfWidth = halfWidthFor(width);
  return faces
    .filter(({ isGap }) => isGap)
    .filter((_, i) => i % 3 === 0)
    .flatMap((face) => {
      face.wavefront.reaches(halfWidth);
      const edges = face.rings.flat().flatMap((side) => side.edges);
      const corners = edges.map(({ from }) => from);
      const marks = new Set(edges.flatMap((edge) => face.wavefront.pathOf(edge, halfWidth)));
      return [...marks]
        .filter((mark) => mark.width > 0.5)
        .flatMap(({ x, y }) =>
          Array.from({ length: 14 }, (_, i) => {
            const [angle, far] = [0.3 + (2 * Math.PI * i) / 7, i < 7 ? 0.3 : 0.9];
            return { x: x + far * Math.cos(angle), y: y + far * Math.sin(angle) };
          }),
        )
        .filter((at) => contains(corners, at))
        .map((at) => ({ at, face, away: 0 }));
    });
}

test.each(['starter/altair', 'starter/6434', 'gallery/royalty', 'gallery/fireworks_ii', 'starter/4612'])(
  '%s has no flaps where strips meet',
  (name) => {
    const { draw, pieces } = open(name);
    for (const width of [15, 22, 30]) {
      const visibleAt = lookAt(draw(width));
      const wrong = samplesAtCorners(pieces.faces.all, width).filter(({ at, face }) => {
        const visible = visibleAt(at);
        return visible.length > 1 || visible.some((strip) => !stripsAround(face).has(strip));
      });
      expect(wrong.map((sample) => show(sample, width))).toEqual([]);
    }
  },
);

test('the order of strips plays no role in a gap', () => {
  const { design, traced, draw, pieces } = open('gallery/festival');
  const turned: TracedGroup = { ...traced, strips: traced.strips.toReversed() };
  for (const width of [6, 14, 25]) {
    const visibleAt = lookAt(draw(width));
    const turnedAt = lookAt(outlineStrips(withWidth(design, width), turned));
    const wrong = samplesIn(pieces.faces.all, 80).filter(({ at }) => {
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
    const closing = pieces.faces.all.filter(
      ({ isGap, wavefront }) =>
        isGap && Math.abs(defined(wavefront.closesAt(), 'width') - halfWidthFor(first ?? 0)) < 1e-6,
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
