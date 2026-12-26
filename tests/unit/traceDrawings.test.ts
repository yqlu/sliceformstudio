// Small drawings of cases that no recording has. The legacy app traced the same drawings, opened as files, and
// what it made of them is quoted here.
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex } from '../../src/core/brand.ts';
import { contains, isFilled } from '../../src/core/geometry/polygon.ts';
import type { Design } from '../../src/core/model/design.ts';
import type { StrandTable } from '../../src/core/pattern/strandsIn.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { cropped as croppedTo, type SpotRef } from '../support/crops.ts';
import { outlinesOneByOne } from '../support/oneByOne.ts';
import type { XY } from '../support/recordings.ts';
import { outlineDistance, traceAll } from '../support/trace.ts';
import { type DrawnTile, drawDesign } from '../support/traceDrawing.ts';

type Polylines = readonly (readonly XY[])[];

const box = (left: number, top: number, right: number, bottom: number): DrawnTile['corners'] => [
  [left, top],
  [right, top],
  [right, bottom],
  [left, bottom],
];
const square = (left: number, top: number, strands: Polylines): DrawnTile => ({
  corners: box(left, top, left + 100, top + 100),
  strands,
});

type Corner =
  | readonly [kind: 'vertex' | 'edgeMidpoint', tile: number, index: number]
  | readonly [kind: 'center', tile: number];

/** A drawing cropped to the hull of some corners, midpoints and centres of its tiles. */
function cropped(tiles: readonly DrawnTile[], corners: readonly Corner[]) {
  const { design, strands } = drawDesign(tiles);
  const spots = corners.map((corner): SpotRef => {
    const tile = defined(design.groups[0]?.tiles[corner[1]], 'tile').id;
    if (corner[0] === 'center') return { kind: 'center', tile };
    if (corner[0] === 'vertex') return { kind: 'vertex', tile, vertex: corner[2] };
    const sides = defined(tiles[corner[1]], 'drawn tile').corners.length;
    return { kind: 'edgeMidpoint', edge: { tile, edge: edgeIndex(corner[2], sides) } };
  });
  return { design: croppedTo(design, spots), strands };
}

/** Cuts tile 0 in half along y = 50. Tile 1 is above it, so that no crop line is on an edge of tile 0. */
const TOP_HALF: readonly Corner[] = [
  ['vertex', 1, 0],
  ['vertex', 1, 1],
  ['edgeMidpoint', 0, 1],
  ['edgeMidpoint', 0, 3],
];
const croppedInTheMiddle = (lower: Polylines, upper: Polylines) =>
  cropped([square(0, 0, lower), square(0, -100, upper)], TOP_HALF);

/** Strands are named by tile and position, as in the recordings, with an r if the strip runs against them. */
function trace(
  { design, strands }: { readonly design: Design; readonly strands: StrandTable },
  draw = outlineStrips,
) {
  const [group] = traceAll(design, strands);
  const traced = defined(group, 'group');
  const strips = traced.strips.map(({ path, closed, startsOver, extended, lengths }) => ({
    path: path
      .map(({ strand: { tile, strand }, reversed }) => {
        const position = (design.groups[0]?.tiles ?? []).findIndex((other) => other.id === tile);
        return `${position}:${strand}${reversed ? 'r' : ''}`;
      })
      .join(' '),
    closed,
    over: startsOver,
    extended,
    lengths: lengths.map((segment) => segment.map((length) => Number(length.toFixed(3)))),
  }));
  return { strips, strands: [...traced.strands.values()], outlines: draw(design, traced) };
}

describe('what covers the end of a strip', () => {
  const LEFT: readonly XY[] = [
    [25, 0],
    [55, 100],
  ];
  const RIGHT: readonly XY[] = [
    [55, 0],
    [25, 100],
  ];
  const under = [
    [40, 40.952, 37.286, 50, 22.51, 0.747, 27.49, -0.747],
    [46.801, 63.62, 41.82, 65.115, 40, 59.048, 42.714, 50],
  ];
  const over = [[57.49, 0.747, 38.18, 65.115, 33.199, 63.62, 52.51, -0.747]];

  /** Upside down, with its corner in the region. It ends 0.03 px beside the crossing at (40, 50). */
  const vBeside = (side: -1 | 1): readonly XY[] => {
    const corner = 40 + 8 * side;
    const end = 40 + 0.03 * side;
    // It goes on to the bottom edge, 3.5 times as far down from the corner as the crop line.
    return [
      [corner + 28 * side, 100],
      [corner, 30],
      [corner + 3.5 * (end - corner), 100],
    ];
  };

  test('the strand at the same place', () => {
    const { strips, outlines } = trace(croppedInTheMiddle([LEFT, RIGHT], []));
    expect(strips.every(({ extended }) => extended.end)).toBe(true);
    expect(outlineDistance(defined(outlines[0], 'outline'), under)).toBeLessThan(0.002);
    expect(outlineDistance(defined(outlines[1], 'outline'), over)).toBeLessThan(0.002);
  });

  test.each([
    ['right', 1],
    ['left', -1],
  ] as const)('nothing, where more than two are in one place: one more on the %s', (_, side) => {
    const { strips, outlines } = trace(croppedInTheMiddle([LEFT, RIGHT, vBeside(side)], []));
    // The crop line cuts the third strand twice. Only its end near the other two crosses anything.
    expect(strips.map(({ extended }) => extended.end)).toEqual([true, true, true]);
    expect(strips.map(({ extended }) => extended.start)).toEqual([false, false, false]);
    // Each is there in full, so the last one is on top.
    const seen = Array.from({ length: 24 }, (_, i) => {
      const angle = (Math.PI * (i + 0.5)) / 12;
      const at = { x: 40 + 1.5 * Math.cos(angle), y: 50 + 1.5 * Math.sin(angle) };
      return outlines.flatMap((outline, strip) => (isFilled(outline, at) ? [strip] : []));
    });
    expect(seen.filter((strips) => String(strips) !== '0,1,2')).toEqual([]);
  });

  test('on a long crop line, not a strand that ends 1.2 px beside', () => {
    // Two strands cross at x = 701 on the crop line. Another one leaves the region 1.2 px to the left of them, which is within
    // 0.001 of the length of the line. The legacy app takes that for one place, and then cuts nothing out of the other two.
    const wide = (top: number, strands: Polylines): DrawnTile => ({
      corners: [
        [0, top],
        [1500, top],
        [1500, top + 100],
        [0, top + 100],
      ],
      strands,
    });
    const beside: readonly XY[] = [
      [640, 0],
      [759.6, 100],
    ];
    const pair: Polylines = [
      [
        [721, 0],
        [681, 100],
      ],
      [
        [681, 0],
        [721, 100],
      ],
    ];
    // It has a slit of its own, or it would be no strip.
    const across: XY[] = [
      [660, 0],
      [640, 100],
    ];
    const outlinesOf = (...strands: Polylines) => {
      // The third strand touches the other two, so what counts here shows only if each is drawn alone.
      const drawing = cropped([wide(0, strands), wide(-100, [])], TOP_HALF);
      const { strips, outlines } = trace(drawing, outlinesOneByOne);
      expect(strips.slice(-2).every(({ extended }) => extended.end)).toBe(true);
      return outlines;
    };
    // Without the third strand, the first one of the two goes under, and is cut in two.
    expect(outlinesOf(...pair).map((outline) => outline.length)).toEqual([2, 1]);
    expect(outlinesOf(beside, across, ...pair).slice(2)).toEqual(outlinesOf(...pair));
  });

  test('nothing, if every strand that it crossed at an edge was cropped away', () => {
    // The legacy app fails. The other strand leaves the region 0.2 px from where the two meet, at (100, 49.8).
    const { strips, outlines } = trace(
      croppedInTheMiddle(
        [
          [
            [70, 0],
            [70, 9.8],
            [100, 49.8],
          ],
          [
            [70, 100],
            [100, 49.8],
          ],
        ],
        [],
      ),
    );
    // Nothing is on top of it there, so it is in one piece, and sticks out by 15 px.
    expect(strips.map(({ path, over, extended }) => ({ path, over, extended }))).toEqual([
      { path: '0:0', over: false, extended: { start: false, end: true } },
    ]);
    const inFull = [[67.4, 0, 67.4, 10.667, 106.92, 63.36, 111.08, 60.24, 72.6, 8.933, 72.6, 0]];
    expect(outlineDistance(defined(outlines[0], 'outline'), inFull)).toBeLessThan(0.002);
  });

  test('a strip that passes over one point twice', () => {
    // It starts and ends at (0, 50) and goes over both times, because it crosses one strip in between. With the third strand,
    // more than two are there, so none is on top, and each is there in full. The legacy app takes the start and the end for one
    // line, and also cuts out what is between them.
    const { strips, outlines } = trace(
      drawDesign([
        square(0, 0, [
          [
            [0, 50],
            [100, 30],
          ],
          [
            [70, 100],
            [0, 50],
          ],
          [
            [0, 50],
            [30, 20],
            [40, 0],
          ],
        ]),
        square(100, 0, [
          [
            [100, 30],
            [160, 40],
            [150, 100],
          ],
          [
            [130, 0],
            [120, 100],
          ],
        ]),
        square(100, 100, [
          [
            [150, 100],
            [140, 150],
            [100, 160],
          ],
        ]),
        square(0, 100, [
          [
            [100, 160],
            [60, 140],
            [70, 100],
          ],
        ]),
      ]),
    );
    expect(strips.map(({ path }) => path)).toEqual(['0:0 1:0 2:0 3:0 0:1', '0:2', '1:1']);
    const inFull = [[-12.4, 58.8, 27.9, 18.5, 37.7, -1.2, 42.3, 1.2, 32.1, 21.5, -8.8, 62.4]];
    expect(outlineDistance(defined(outlines[1], 'outline'), inFull)).toBeLessThan(0.1);
  });
});

describe('where strands meet', () => {
  test.each([
    [0.6, [[200.002]]],
    [1.2, [[100], [100.007]]],
  ])('a turn of 0.01 radians at an edge makes a crease: %d px in 100', (down, lengths) => {
    const { strips } = trace(
      drawDesign([
        square(0, 0, [
          [
            [0, 50],
            [100, 50],
          ],
        ]),
        square(100, 0, [
          [
            [100, 50],
            [200, 50 + down],
          ],
        ]),
      ]),
    );
    expect(strips.map((strip) => strip.lengths)).toEqual([lengths]);
  });

  test('a strip has a slit where another one ends at an edge, whichever tile is first', () => {
    const one = square(100, 0, [
      [
        [100, 50],
        [200, 50],
      ],
    ]);
    const two = square(0, 0, [
      [
        [0, 50],
        [100, 50],
      ],
      [
        [30, 0],
        [100, 50],
      ],
    ]);
    const lengthsOf = (...tiles: readonly DrawnTile[]) =>
      trace(drawDesign(tiles)).strips.map(({ lengths, over }) => ({ lengths, over }));
    expect(lengthsOf(one, two)).toEqual([
      { lengths: [[100, 100]], over: false },
      { lengths: [[86.023, 15]], over: true },
    ]);
    expect(lengthsOf(two, one)).toEqual(lengthsOf(one, two));
  });

  test('a strand that leaves through the first corner of the hull is cut by the side that closes it', () => {
    const { strands } = trace(
      cropped(
        [
          square(0, 0, [
            [
              [100, 50],
              [0, 50],
            ],
          ]),
          square(100, 0, []),
        ],
        [
          ['center', 0],
          ['vertex', 0, 1],
          ['vertex', 0, 2],
          ['vertex', 1, 1],
          ['vertex', 1, 2],
        ],
      ),
    );
    // On the other side there it would be at proportion 1, at 0.785398 radians.
    const end = defined(strands[0]?.[0], 'strand').end;
    expect(end).toMatchObject({ edge: null, proportion: 0, angle: 2.356043, point: { x: 0, y: 0 } });
  });

  test('two crossings close to each other on an edge are kept apart', () => {
    const left: Polylines = [
      [
        [0, 20],
        [100, 50],
      ],
      [
        [0, 80],
        [100, 50],
      ],
      [
        [0, 10],
        [100, 52],
      ],
      [
        [0, 95],
        [100, 52],
      ],
    ];
    const right = left.map((line) => line.map(([x, y]): XY => [200 - x, y]));
    const { design, strands } = drawDesign([square(0, 0, left), square(100, 0, right)]);
    // Narrow enough that the strips don't fill the gap between the two crossings.
    const settings = { ...design.settings, thickness: 0.5 };
    const { strips, outlines } = trace({ design: { ...design, settings }, strands });
    expect(strips.map(({ path }) => path)).toEqual(['0:0 1:1r', '0:1 1:0r', '0:2 1:3r', '0:3 1:2r']);
    const visibleAt = (x: number, y: number) =>
      outlines.flatMap((outline, i) => (outline.some((polygon) => contains(polygon, { x, y })) ? [i] : []));
    expect(visibleAt(100.01, 50)).toEqual([0]);
    expect(visibleAt(100.01, 52)).toHaveLength(1);
    expect([2, 3]).toContain(visibleAt(100.01, 52)[0]);
  });

  test('what crosses a strip at an edge is cut out of it, also if it is only in the next tile', () => {
    // 0:1 is cropped away, so what passes over the end of 0:0 is only in tile 1, where it is 1:1. The legacy app
    // looks for it at the same proportion of the edge there, where 1:2 is, and not at its mirror image.
    const { strips, outlines } = trace(
      cropped(
        [
          {
            corners: [
              [0, 0],
              [100, 0],
              [100, 100],
              [0, 100],
              [0, 70],
            ],
            strands: [
              [
                [0, 12],
                [100, 69.7],
              ],
              [
                [89, 100],
                [100, 69.7],
              ],
            ],
          },
          {
            corners: [
              [100, 0],
              [200, 0],
              [200, 70],
              [200, 100],
              [100, 100],
            ],
            strands: [
              [
                [100, 69.7],
                [200, 66.2],
              ],
              [
                [100, 69.7],
                [125, 0],
              ],
              [
                [100, 30.3],
                [110, 0],
              ],
            ],
          },
          square(0, -100, []),
          square(100, -100, []),
        ],
        [
          ['vertex', 0, 4],
          ['vertex', 1, 2],
          ['vertex', 2, 0],
          ['vertex', 3, 1],
        ],
      ),
    );
    expect(strips.map(({ path, over }) => ({ path, over }))).toEqual([
      { path: '0:0 1:0', over: false },
      { path: '1:1', over: true },
      { path: '1:2', over: false },
    ]);
    const cutOnBothSides = [
      [98.6, 65.889, 96.815, 70.867, -1.299, 14.252, 1.299, 9.748],
      [200.091, 68.798, 101.852, 72.237, 103.742, 66.968, 199.909, 63.602],
    ];
    expect(outlineDistance(defined(outlines[0], 'outline'), cutOnBothSides)).toBeLessThan(0.01);
  });
});

describe('strips that the legacy app cuts wrongly', () => {
  test('both strips get a slit where they cross, also if one was cut close to its first corner', () => {
    // The crop line takes off the corner at (60, 49.2), so strand 0:0 leaves the edge at a slightly different
    // angle. The legacy app then no longer finds what it knew about the strand, and gives strip 0 a crease
    // where strip 1 has a slit: [[50.839], [100.412], [1.6]].
    const cut: readonly XY[] = [
      [9.2, 100],
      [60, 49.2],
      [50, 0],
    ];
    const lower: Polylines = [
      cut,
      [
        [50, 0],
        [20, 100],
      ],
    ];
    const upper: Polylines = [
      [
        [50, 0],
        [30, -98.4],
        [30, -100],
      ],
      [
        [50, 0],
        [80, -100],
      ],
    ];
    const { strips } = trace(croppedInTheMiddle(lower, upper));
    expect(strips.map(({ path, lengths }) => ({ path, lengths }))).toEqual([
      { path: '0:0 1:0', lengths: [[50.839, 100.412], [1.6]] },
      { path: '1:1r 0:1', lengths: [[104.403, 52.202]] },
    ]);
  });

  test('a strip that bounces into a strand at the same angle folds back on itself', () => {
    // The last 40 px of both strands lie on each other. Without the crease, the strip would go straight on.
    const { strips } = trace(
      drawDesign([
        square(0, 0, [
          [
            [20, 0],
            [50, 40],
            [50, 50],
            [100, 50],
          ],
          [
            [100, 50],
            [60, 50],
            [60, 100],
          ],
        ]),
        square(100, 0, []),
      ]),
    );
    expect(strips.map(({ path, lengths }) => ({ path, lengths }))).toEqual([
      { path: '0:0 0:1', lengths: [[50], [10], [50], [40], [50]] },
    ]);
  });

  test("a strand that ends at an edge doesn't bounce into one that goes on", () => {
    // 0:1 finds no partner across the edge, because 0:2 goes on in 1:1. The legacy app tries to join 0:1 and 0:2
    // first. That strip would cross nothing that was decided before, so it waits, and then 0:2 does go on in 1:1.
    // But it still counts as bounced and has a crease at the edge, [[86.023], [50, 50]], though 0:1 has a slit
    // there.
    const { strips } = trace(
      drawDesign([
        square(0, 0, [
          [
            [0, 10],
            [100, 20],
          ],
          [
            [80, 100],
            [100, 50],
          ],
          [
            [30, 100],
            [100, 50],
          ],
        ]),
        square(100, 0, [
          [
            [100, 20],
            [200, 80],
          ],
          [
            [100, 50],
            [200, 50],
          ],
        ]),
      ]),
    );
    expect(strips.map(({ path, lengths }) => ({ path, lengths }))).toEqual([
      { path: '0:0 1:0', lengths: [[100.499], [58.31, 58.31]] },
      { path: '0:2 1:1', lengths: [[86.023, 50, 50]] },
      { path: '0:1', lengths: [[53.852, 15]] },
    ]);
  });
});

test('a loop that crosses one strip twice goes under it once', () => {
  // The loop runs around the corner that four tiles share, 40 px away from it.
  const { strips, outlines } = trace(
    drawDesign([
      square(0, 0, [
        [
          [60, 100],
          [60, 60],
          [100, 60],
        ],
        [
          [0, 80],
          [100, 80],
        ],
      ]),
      square(100, 0, [
        [
          [100, 60],
          [140, 60],
          [140, 100],
        ],
        [
          [100, 80],
          [200, 80],
        ],
      ]),
      square(0, 100, [
        [
          [60, 100],
          [60, 140],
          [100, 140],
        ],
      ]),
      square(100, 100, [
        [
          [140, 100],
          [140, 140],
          [100, 140],
        ],
      ]),
    ]),
  );
  // It crosses the level strip at (60, 80) and (140, 80).
  expect(strips.map(({ closed, over }) => ({ closed, over }))).toEqual([
    { closed: true, over: true },
    { closed: false, over: false },
  ]);
  const loop = [
    ...[137.4, 82.6, 142.6, 82.6, 142.6, 142.6, 57.4, 142.6, 57.4, 57.4, 142.6, 57.4],
    ...[142.6, 77.4, 137.4, 77.4, 137.4, 62.6, 62.6, 62.6, 62.6, 137.4, 137.4, 137.4],
  ];
  const level = [
    [0, 77.4, 57.4, 77.4, 57.4, 82.6, 0, 82.6],
    [62.6, 77.4, 200, 77.4, 200, 82.6, 62.6, 82.6],
  ];
  expect(outlineDistance(defined(outlines[0], 'outline'), [loop])).toBeLessThan(0.002);
  expect(outlineDistance(defined(outlines[1], 'outline'), level)).toBeLessThan(0.002);
});

describe('strips that end right behind a crossing', () => {
  // The legacy app cuts the slit and ends the strip right after it, as if there were no crossing.
  /** Two strands that cross at (50, height), one from the left to the right and one the other way. */
  const crossingAt = (height: number, bottom: number): Polylines => {
    const x = 50 + (20 * (bottom - height)) / height;
    return [
      [
        [30, 0],
        [x, bottom],
      ],
      [
        [70, 0],
        [100 - x, bottom],
      ],
    ];
  };
  const before = Math.hypot(20, 49.2);
  const behind = (before * 0.8) / 49.2;

  test.each([
    ['at a crop line', croppedInTheMiddle(crossingAt(49.2, 100), [])],
    ['at the outside', drawDesign([{ ...square(0, 0, crossingAt(49.2, 50)), corners: box(0, 0, 100, 50) }])],
  ])('%s, stick out like those that end at one', (_, drawn) => {
    const { strips, outlines } = trace(drawn);
    expect(strips.map(({ path, extended }) => ({ path, extended }))).toEqual([
      { path: '0:0', extended: { start: false, end: true } },
      { path: '0:1', extended: { start: false, end: true } },
    ]);
    for (const { lengths } of strips) {
      expect(lengths).toEqual([[Number(before.toFixed(3)), Number((behind + 15).toFixed(3))]]);
    }
    // The first one goes under and comes out on the other side.
    const atTheCrossing = trace(croppedInTheMiddle(crossingAt(50, 100), []));
    expect(atTheCrossing.strips.map(({ extended }) => extended)).toEqual(
      strips.map(({ extended }) => extended),
    );
    expect(outlines.map((outline) => outline.length)).toEqual([2, 1]);
    outlines.forEach((outline, i) => {
      const recorded = defined(atTheCrossing.outlines[i], 'outline');
      const flat = recorded.map((polygon) => polygon.flatMap(({ x, y }) => [x, y]));
      expect(outlineDistance(outline, flat)).toBeLessThan(1);
    });
  });

  test('with one slit, also if the crop line is so long that the ends count as crossing as well', () => {
    // Both strips cross 0.3 px before the crop line and end 0.24 px from each other, on a line of 1500 px.
    const shifted = crossingAt(49.7, 100).map((line) => line.map(([x, y]): XY => [x + 700, y]));
    const { strips } = trace(
      cropped(
        [
          { corners: box(0, 0, 1500, 100), strands: shifted },
          { corners: box(0, -100, 1500, 0), strands: [] },
        ],
        TOP_HALF,
      ),
    );
    const length = Math.hypot(20, 49.7);
    for (const { extended, lengths } of strips) {
      expect(extended).toEqual({ start: false, end: true });
      expect(lengths).toEqual([[Number(length.toFixed(3)), Number(((length * 0.3) / 49.7 + 15).toFixed(3))]]);
    }
    expect(strips).toHaveLength(2);
  });

  test('also right next to a strand that runs along the crop line', () => {
    // The level strand is 0.005 px outside, which still counts as inside, and the other one is cut just before it.
    const { strips, outlines } = trace(
      croppedInTheMiddle(
        [
          [
            [0, 50.005],
            [100, 50.005],
          ],
          [
            [50, 0],
            [50, 100],
          ],
        ],
        [],
      ),
    );
    expect(strips.map(({ lengths }) => lengths)).toEqual([[[50, 50]], [[50, 15]]]);
    // It sticks out to the other side.
    const lowest = Math.max(...defined(outlines[1], 'outline').flatMap((part) => part.map(({ y }) => y)));
    expect(lowest).toBeCloseTo(65, 3);
  });

  test('from either end, and only there', () => {
    const [one, other] = crossingAt(49.2, 100);
    const drawn = croppedInTheMiddle(
      [one, other].map((line) => defined(line, 'line').toReversed()),
      [],
    );
    expect(trace(drawn).strips.map(({ extended }) => extended)).toEqual([
      { start: true, end: false },
      { start: true, end: false },
    ]);
  });

  test('up to 4 px behind it at a crop line, and up to 1 px where the strand ends by itself', () => {
    const extendedAt = (...crossing: Parameters<typeof crossingAt>) =>
      trace(croppedInTheMiddle(crossingAt(...crossing), [])).strips.map(({ extended }) => extended.end);
    expect(extendedAt(46.4, 100)).toEqual([true, true]);
    expect(extendedAt(46.2, 100)).toEqual([false, false]);
    const whole = (y: number) =>
      trace(drawDesign([{ corners: box(0, 0, 100, 50), strands: crossingAt(y, 50) }])).strips.map(
        ({ extended }) => extended.end,
      );
    expect(whole(49.2)).toEqual([true, true]);
    expect(whole(48.9)).toEqual([false, false]);
  });

  test('also if the only slit is at the other end', () => {
    /** Near its tip, a level strand crosses an upright one right on one crop line, and ends at the other one. */
    const acrossTheTip = (width: number) => {
      const [x, y] = [50 - width / 2, 50 - 1.5 * width];
      const upright: readonly XY[] = [
        [x, 0],
        [x, 100],
      ];
      const level: readonly XY[] = [
        [0, y],
        [100, y],
      ];
      const tiles = [square(0, 0, [upright, level]), square(0, -100, [])];
      const { strips } = trace(
        cropped(tiles, [
          ['vertex', 1, 0],
          ['vertex', 1, 1],
          ['center', 0],
        ]),
      );
      const { extended, lengths } = defined(
        strips.find(({ path }) => path === '0:1'),
        'strip',
      );
      return { extended, lengths };
    };
    expect(acrossTheTip(3)).toEqual({ extended: { start: true, end: true }, lengths: [[15, 18]] });
    expect(acrossTheTip(5)).toEqual({ extended: { start: true, end: false }, lengths: [[15, 5]] });
  });
});

test('a strand that crosses itself has a gap where it goes under', () => {
  // The level strand crosses its loop, so it goes over and under itself in different pieces.
  const knot: readonly XY[] = [
    [20, 100],
    [80, 40],
    [80, 20],
    [20, 20],
    [20, 40],
    [80, 100],
  ];
  const { strips, outlines } = trace(
    drawDesign([
      square(0, 0, [
        knot,
        [
          [0, 50],
          [100, 50],
        ],
      ]),
    ]),
  );
  expect(strips[0]?.lengths.map((segment) => segment.length)).toEqual([3, 1, 1, 1, 3]);
  // It crosses itself at (50, 70). Only the piece that goes over is there, and not the ends of the two under it.
  for (const [x, y] of [
    [51, 70],
    [49, 70],
    [50, 71],
    [50, 69],
  ] as const) {
    expect(outlines[0]?.filter((part) => contains(part, { x, y }))).toHaveLength(1);
  }
});

describe('strands that return to the edge they started from', () => {
  const paths = ({ strips }: ReturnType<typeof trace>) =>
    strips.map(({ path, closed }) => ({ path, closed }));

  test('go on at both ends, and cross what ends there', () => {
    // The legacy app only knows about the first end of 0:0. There, 1:1 would be a strip of its own, and 0:1 and 0:0
    // would not cross.
    const traced = trace(
      drawDesign([
        square(0, 0, [
          [
            [100, 30],
            [60, 50],
            [100, 70],
          ],
          [
            [80, 100],
            [100, 70],
          ],
        ]),
        square(100, 0, [
          [
            [100, 30],
            [200, 20],
          ],
          [
            [100, 70],
            [200, 80],
          ],
        ]),
      ]),
    );
    expect(paths(traced)).toEqual([
      { path: '1:0r 0:0 1:1', closed: false },
      { path: '0:1', closed: false },
    ]);
    expect(traced.strips.map(({ lengths }) => lengths)).toEqual([
      [[100.499], [44.721], [44.721, 100.499]],
      [[36.056, 15]],
    ]);
  });

  /** Like the petals in one of the author's old files. It starts and ends at the same place. */
  const PETAL: readonly XY[] = [
    [100, 50],
    [70, 30],
    [70, 70],
    [100, 50],
  ];

  test('a petal next to two strands crosses itself', () => {
    // The legacy app uses 1:1 twice here, and doesn't open strip view if a petal has petals next to it too.
    const traced = trace(
      drawDesign([
        square(0, 0, [PETAL]),
        square(100, 0, [
          [
            [100, 50],
            [150, 0],
          ],
          [
            [100, 50],
            [150, 100],
          ],
        ]),
      ]),
    );
    expect(paths(traced)).toEqual([{ path: '1:1r 0:0 1:0', closed: false }]);
    expect(traced.strips[0]?.lengths).toEqual([[70.711, 36.056], [40], [36.056, 70.711]]);
  });

  test('two petals back to back are a loop in the shape of an 8', () => {
    // The legacy app fails.
    const traced = trace(
      drawDesign([
        square(0, 0, [PETAL]),
        square(100, 0, [
          [
            [100, 50],
            [130, 30],
            [130, 70],
            [100, 50],
          ],
        ]),
      ]),
    );
    expect(paths(traced)).toEqual([{ path: '0:0 1:0', closed: true }]);
    expect(traced.strips[0]?.lengths).toEqual([
      ...[[36.056], [40], [36.056, 36.056], [40]],
      [36.056, 36.056],
    ]);
    // It crosses itself at (100, 50). There, the outline follows the part on top, which runs from the bottom left to the top
    // right, as far as it lies on the other one.
    const corners = [
      ...[132.6, 74.9, 100, 53.1, 104.7, 50, 127.4, 65.1, 127.4, 34.9],
      ...[67.4, 74.9, 67.4, 25.1, 100, 46.9, 95.3, 50, 72.6, 34.9, 72.6, 65.1, 132.6, 25.1],
    ];
    const outline = defined(traced.outlines[0], 'outline').flat();
    const missing = corners.flatMap((x, i) => {
      const y = corners[i + 1];
      if (i % 2 === 1 || y === undefined) return [];
      return outline.some((at) => Math.hypot(at.x - x, at.y - y) < 0.1) ? [] : [[x, y]];
    });
    expect(missing).toEqual([]);
  });

  test('a petal alone at the outside sticks out where it crosses itself', () => {
    const traced = trace(drawDesign([square(0, 0, [PETAL])]));
    expect(traced.strips.map(({ closed, lengths }) => ({ closed, lengths }))).toEqual([
      { closed: false, lengths: [[15, 36.056], [40], [36.056, 15]] },
    ]);
  });

  test('a petal next to nothing is a loop of its own', () => {
    // Its two ends bounce into each other, like those of two strands would.
    const traced = trace(drawDesign([square(0, 0, [PETAL]), square(100, 0, [])]));
    expect(traced.strips.map(({ closed, lengths }) => ({ closed, lengths }))).toEqual([
      { closed: true, lengths: [[36.056], [40], [36.056], [36.056]] },
    ]);
  });

  test('a strand of length 0 is a strip of its own, and crosses nothing', () => {
    // Some settings of a custom motif give one.
    const nowhere: readonly XY[] = [
      [100, 50],
      [100, 50],
    ];
    const traced = trace(
      drawDesign([
        square(0, 0, [
          nowhere,
          [
            [0, 50],
            [100, 50],
          ],
        ]),
        square(100, 0, [
          [
            [100, 50],
            [200, 50],
          ],
        ]),
      ]),
    );
    expect(traced.strips.map(({ path, lengths }) => ({ path, lengths }))).toEqual([
      { path: '0:0', lengths: [[0]] },
      { path: '0:1 1:0', lengths: [[200]] },
    ]);
    expect(traced.outlines.map((outline) => outline.length)).toEqual([0, 1]);
  });
});
