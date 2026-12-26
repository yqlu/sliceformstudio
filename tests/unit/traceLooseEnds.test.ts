// What a strip has behind its last crossing. `docs/strip-drawing.md` has the rule that these tests are about.
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { isFilled, signedArea } from '../../src/core/geometry/polygon.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { boxAround, touch } from '../../src/core/trace/areas.ts';
import { intersect, type Region, subtract, union, widen } from '../../src/core/trace/clipper.ts';
import type { Side } from '../../src/core/trace/gaps.ts';
import { layersOf } from '../../src/core/trace/layers.ts';
import {
  halfWidthFor,
  outlinePieces,
  outlineStrips,
  piecesOf,
  type StripPieces,
} from '../../src/core/trace/outline.ts';
import type { StripOutline } from '../../src/core/trace/strip.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { stripViewOf } from '../../src/editor/tracing/stripView.ts';
import { openExact } from '../support/compare.ts';
import { jumpsOf, lineOf, lookAt, middleOf, steps, thickArea, withWidth } from '../support/drawnStrips.ts';
import type { XY } from '../support/recordings.ts';
import { outlineDistance, traceAll } from '../support/trace.ts';
import { drawDesign } from '../support/traceDrawing.ts';

const withExtension = (design: Design, extension: number): Design => ({
  ...design,
  settings: { ...design.settings, extension },
});

/** One tile of 100 × 100 px. */
function drawTile(strands: readonly (readonly XY[])[], extension: number) {
  const { design, strands: table } = drawDesign([
    {
      corners: [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ],
      strands,
    },
  ]);
  const extended = withExtension(design, extension);
  const [traced] = traceAll(extended, table);
  const pieces = piecesOf(extended, defined(traced, 'group'));
  return { pieces, draw: (thickness: number) => outlinePieces(pieces, { thickness }) };
}

const at = (x: number, y: number): Point<'group'> => ({ x, y });

/** What is in both. */
const shared = (one: Region, other: Region): Region => subtract(one, subtract(one, other));

describe('two strips that cross once', () => {
  // With 9.8 px on the slider, half a strip is 5 px wide.
  const LEVEL: readonly XY[] = [
    [0, 50],
    [100, 50],
  ];
  const UPRIGHT: readonly XY[] = [
    [50, 0],
    [50, 100],
  ];

  test('are drawn in full width with straight ends, and the upper one lies on the lower one', () => {
    const { draw } = drawTile([LEVEL, UPRIGHT], 0);
    const [under, over] = draw(9.8);
    expect(outlineDistance(defined(over, 'strip'), [[45, 0, 45, 100, 55, 100, 55, 0]])).toBeLessThan(0.001);
    const halves = [
      [0, 45, 0, 55, 45, 55, 45, 45],
      [55, 45, 55, 55, 100, 55, 100, 45],
    ];
    expect(outlineDistance(defined(under, 'strip'), halves)).toBeLessThan(0.001);
  });

  test('at the edge of a tile, the end of the upper one is cut out of the lower one, all around if it is short', () => {
    // They cross at (100, 50), and their ends are 2.5 px long.
    const strands: readonly (readonly XY[])[] = [
      [
        [50, 0],
        [100, 50],
      ],
      [
        [50, 100],
        [100, 50],
      ],
    ];
    const outlines = drawTile(strands, 0.05).draw(9.8);
    // Behind the end of the upper one, nothing divides the lower one.
    expect(outlines.map((outline) => outline.length)).toEqual([1, 1]);
    const [one, other] = [defined(outlines[0], 'strip'), defined(outlines[1], 'strip')];
    const both = [0, 1].flatMap((side) =>
      widen([[at(50, 100 * side), at(101.768, side === 0 ? 51.768 : 48.232)]], 5),
    );
    expect(thickArea(subtract(union(both, []), [...one, ...other]), 0.01)).toBeLessThan(0.01);
    expect(thickArea(shared(one, other), 0.01)).toBeLessThan(0.01);
  });
});

test('loose ends that lie on each other are both there in full, and don’t meet halfway', () => {
  // Behind their last crossings, they are 10 px apart.
  const strands: readonly (readonly XY[])[] = [
    [
      [0, 20],
      [45, 60],
      [45, 100],
    ],
    [
      [100, 20],
      [55, 60],
      [55, 100],
    ],
    [
      [0, 40],
      [100, 41],
    ],
  ];
  const visibleAt = lookAt(drawTile(strands, 0.8).draw(15.8));
  // Half of each is 8 px wide, so they share what is between 47 and 53.
  const [left, right] = [visibleAt(at(46, 80)), visibleAt(at(54, 80))];
  expect([left.length, right.length]).toEqual([1, 1]);
  expect(left).not.toEqual(right);
  for (const x of [47.5, 50, 52.5]) expect(visibleAt(at(x, 80))).toEqual([...left, ...right]);
});

describe('a loose end where it lies on a strip that it doesn’t cross', () => {
  // The end is at the bottom, behind the level strip. The other one turns round next to it, so that both are at (50, 86).
  const LEVEL: readonly XY[] = [
    [0, 40],
    [100, 40],
  ];
  const END: readonly XY[] = [
    [50, 0],
    [50, 60],
    [60, 100],
  ];
  const OTHER: readonly XY[] = [
    [0, 90],
    [44, 88],
    [0, 80],
  ];
  const topAt = (strands: readonly (readonly XY[])[]) =>
    lookAt(drawTile(strands, 0.3).draw(18))(at(50, 86)).at(-1);

  // Of two strips that cross, the later one is on top here.
  test('is on top if it is at its last crossing, although the other strip comes later', () => {
    expect(topAt([LEVEL, END, OTHER])).toBe(1);
  });

  test('is under it if it is at its last crossing, although the other strip comes earlier', () => {
    expect(topAt([OTHER, END, LEVEL])).toBe(0);
  });
});

/** Every whole px in a region. */
function gridIn(region: Region): readonly Point<'group'>[] {
  const [xs, ys] = [region.flat().map(({ x }) => x), region.flat().map(({ y }) => y)];
  if (xs.length === 0) return [];
  const [columns, rows] = [xs, ys].map((all) =>
    steps(Math.floor(Math.min(...all)), Math.ceil(Math.max(...all)), 1),
  );
  return (columns ?? [])
    .flatMap((x) => (rows ?? []).map((y) => at(x + 0.5, y + 0.5)))
    .filter((place) => isFilled(region, place));
}

/** A side in its full width. */
function sheetOf(side: Side, width: number) {
  const paper = widen([lineOf(side)], halfWidthFor(width));
  return { paper, box: boxAround(paper.flat()) };
}

const allLayers = ({ sides }: StripPieces): ReadonlyMap<Side, number> =>
  new Map(sides.flatMap((ofStrip) => [...layersOf(ofStrip)]));

const inFull = (pieces: StripPieces, strip: number, width: number): Region =>
  middleOf(pieces, strip).flatMap((line) => widen([line], halfWidthFor(width)));

/** The strips that cross a loose end where it begins, or right before. There, over and under are as woven. */
function crossedBy({ sides }: StripPieces, strip: number): ReadonlySet<number> {
  const own = defined(sides[strip], 'strip');
  const near = own.filter(({ isLoose, onward, twin }) => isLoose || onward?.isLoose || twin.onward?.isLoose);
  return new Set(
    near.flatMap(({ from, to }) =>
      [from, to].flatMap(({ crossing }) => (crossing ? [crossing.over.strip, crossing.under.strip] : [])),
    ),
  );
}

describe.each([0, 0.05, 0.3, 0.8])('with ends of %s edges', (extension) => {
  test.each([
    'starter/57',
    'gallery/lucky_7',
    'gallery/kaleidoscope',
    'gallery/hibiscus',
    'starter/kitesdarts',
  ])('%s has its loose ends in full width, and no paper beyond that', (name) => {
    const design = withExtension(openExact(name), extension);
    const pieces = piecesOf(design, defined(traceDesign(design)[0], 'group'));
    const layers = allLayers(pieces);
    const layerOf = (side: Side) => defined(layers.get(side), 'layer');
    for (const width of [5, 11, 17, 23, 30]) {
      const outlines = outlinePieces(pieces, { thickness: width });
      const sheets = new Map(pieces.sides.flat().map((side) => [side, sheetOf(side, width)]));
      const sheet = (side: Side) => defined(sheets.get(side), 'sheet');
      const full = pieces.sides.map((_, strip) => inFull(pieces, strip, width));
      const wrong = outlines.flatMap((outline, strip) => {
        const beyond = thickArea(subtract(outline, defined(full[strip], 'strip')), 0.05);
        const ends = defined(pieces.sides[strip], 'strip').filter(({ isLoose }) => isLoose);
        const crossed = crossedBy(pieces, strip);
        const missing = ends.map((end, i) => {
          const { paper, box } = sheet(end);
          const above = pieces.sides.flatMap((others, other) => {
            if (other === strip) return [];
            if (crossed.has(other)) return defined(full[other], 'strip');
            const isAbove = (side: Side) => {
              const by = layerOf(side) - layerOf(end);
              return by > 0 || (by === 0 && other > strip);
            };
            const higher = others
              .filter((side) => touch(sheet(side).box, box) && isAbove(side))
              .flatMap((side) => sheet(side).paper);
            return higher.length > 0 ? intersect(defined(outlines[other], 'outline'), higher) : [];
          });
          return `end ${i}: ${thickArea(subtract(subtract(paper, outline), above), 0.05).toFixed(1)} px²`;
        });
        return [
          ...(beyond > 0.5 ? [`strip ${strip} has ${beyond.toFixed(1)} px² too much`] : []),
          ...missing
            .filter((text) => Number(text.split(' ')[2]) > 0.5)
            .map((text) => `strip ${strip} lacks ${text}`),
        ];
      });
      expect(wrong, `${width} px`).toEqual([]);
    }
  });

  test.each(['starter/kitesdarts', 'gallery/hibiscus', 'starter/girih'])(
    '%s never changes at once while the width grows',
    { timeout: 60_000 },
    (name) => {
      const design = withExtension(openExact(name), extension);
      const pieces = piecesOf(design, defined(traceDesign(design)[0], 'group'));
      const draw = (thickness: number) => outlinePieces(pieces, { thickness });
      expect(jumpsOf(draw, steps(1, 30, 1.45))).toEqual([]);
    },
  );
});

describe.each([
  [30, 0.8],
  [15, 0.3],
])('at %s px and with ends of %s edges', (width, extension) => {
  const drawn = (name: string) => {
    const design = withExtension(openExact(name), extension);
    const pieces = piecesOf(design, defined(traceDesign(design)[0], 'group'));
    return { pieces, outlines: outlinePieces(pieces, { thickness: width }) };
  };

  test.each([
    'starter/57',
    'starter/girih',
    'gallery/altair',
    'gallery/medallion',
    'gallery/fireworks_colored',
  ])('loose ends in %s lie on each other one way round only', (name) => {
    const { pieces, outlines } = drawn(name);
    const visibleAt = lookAt(outlines);
    const ends = pieces.sides
      .flat()
      .filter(({ isLoose, onward, twin }) => isLoose && !(onward && twin.onward));
    const sheets = ends.map((end) => sheetOf(end, width));
    const wrong = ends.flatMap((one, i) =>
      ends.slice(i + 1).flatMap((other, k) => {
        const [own, theirs] = [defined(sheets[i], 'sheet'), defined(sheets[i + 1 + k], 'sheet')];
        if (one.strip === other.strip || !touch(own.box, theirs.box)) return [];
        const both = intersect(own.paper, theirs.paper);
        const tops = gridIn(both).map((place) => visibleAt(place).at(-1));
        const shown = [one, other].map(({ strip }) => tops.filter((top) => top === strip).length);
        return Math.min(...shown) > 2
          ? [`strips ${one.strip} and ${other.strip}: ${shown.join(' and ')} px²`]
          : [];
      }),
    );
    expect(wrong).toEqual([]);
  });

  test.each([
    'starter/57',
    'starter/12filler',
    'starter/heptagonal',
    'starter/pentagonrhomb',
    'gallery/nebula',
  ])('no strip in %s shows through itself', (name) => {
    const area = (region: Region) => region.reduce((sum, polygon) => sum + signedArea(polygon), 0);
    drawn(name).outlines.forEach((outline, strip) => {
      expect(area(outline) - area(union(outline, [])), `strip ${strip}`).toBeLessThan(0.5);
    });
  });

  test.each(['starter/57', 'starter/girih', 'gallery/fireworks_colored', 'gallery/kaleidoscope'])(
    'every line around the strips in %s has paper beside it',
    (name) => {
      drawn(name).outlines.forEach((outline, strip) => {
        const alone = outline.flatMap((polygon) =>
          polygon.filter((from, i) => {
            const to = defined(polygon[(i + 1) % polygon.length], 'corner');
            const long = distance(from, to);
            const beside = (by: number) =>
              at(
                (from.x + to.x) / 2 - ((to.y - from.y) / long) * by,
                (from.y + to.y) / 2 + ((to.x - from.x) / long) * by,
              );
            return long > 1 && !isFilled(outline, beside(0.03)) && !isFilled(outline, beside(-0.03));
          }),
        );
        expect(alone, `strip ${strip}`).toEqual([]);
      });
    },
  );
});

describe('groups', () => {
  const design = withWidth(openExact('old/8s_and_16s_two_groups'), 22);
  const drawAll = (of: Design): readonly (readonly StripOutline[])[] =>
    traceDesign(of).map((group) => outlineStrips(of, group));

  test('don’t change each other’s strips', () => {
    const together = drawAll(design);
    expect(together).toHaveLength(2);
    design.groups.forEach((group, g) => {
      expect(drawAll({ ...design, groups: [group] })).toEqual([together[g]]);
    });
  });

  test('lie on each other in their order, and so do their strips', () => {
    const orderOf = (of: Design) => stripViewOf(of).strips.map(({ ref }) => `${ref.group}/${ref.strip}`);
    const inOrder = (of: Design) =>
      traceDesign(of).flatMap(({ group, strips }) => strips.map(({ index }) => `${group}/${index}`));
    expect(new Set(design.groups.map(({ id }) => id)).size).toBe(2);
    expect(orderOf(design)).toEqual(inOrder(design));
    const turned = { ...design, groups: design.groups.toReversed() };
    expect(orderOf(turned)[0]?.split('/')[0]).toBe(design.groups[1]?.id);
    expect(orderOf(turned)).toEqual(inOrder(turned));
  });
});
