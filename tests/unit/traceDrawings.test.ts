// Small drawings of cases that no recording has. The legacy app traced the same drawings, opened as files, and
// what it made of them is quoted here.
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex } from '../../src/core/brand.ts';
import type { CropPoint, Design } from '../../src/core/model/design.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import type { XY } from '../support/recordings.ts';
import { outlineDistance, traceAll } from '../support/trace.ts';
import { type DrawnTile, drawDesign } from '../support/traceDrawing.ts';

type Polylines = readonly (readonly XY[])[];

const square = (left: number, top: number, strands: Polylines): DrawnTile => ({
  corners: [
    [left, top],
    [left + 100, top],
    [left + 100, top + 100],
    [left, top + 100],
  ],
  strands,
});

type Corner =
  | readonly [kind: 'vertex' | 'edgeMidpoint', tile: number, index: number]
  | readonly [kind: 'center', tile: number];

/** A drawing cropped to the hull of some corners, midpoints and centres of its tiles. */
function cropped(tiles: readonly DrawnTile[], corners: readonly Corner[]) {
  const { design, strands } = drawDesign(tiles);
  const points = corners.map((corner): CropPoint => {
    const tile = defined(design.groups[0]?.tiles[corner[1]], 'tile').id;
    if (corner[0] === 'center') return { kind: 'center', tile };
    if (corner[0] === 'vertex') return { kind: 'vertex', tile, vertex: corner[2] };
    const sides = defined(tiles[corner[1]], 'drawn tile').corners.length;
    return { kind: 'edgeMidpoint', edge: { tile, edge: edgeIndex(corner[2], sides) } };
  });
  return { design: { ...design, crop: { enabled: true, points } }, strands };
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
function trace({ design, strands }: { readonly design: Design; readonly strands: StrandTable }) {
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
  return { strips, strands: [...traced.strands.values()], outlines: outlineStrips(design, traced) };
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

  test.each([
    ['nothing else', []],
    ['one on the right', [vBeside(1)]],
    ['one on the left', [vBeside(-1)]],
  ])('not a strand that the same crop line cuts twice: %s', (_, tip) => {
    const { strips, outlines } = trace(croppedInTheMiddle([LEFT, RIGHT, ...tip], []));
    expect(strips).toHaveLength(2 + tip.length);
    expect(strips.slice(0, 2).map(({ extended }) => extended)).toEqual([
      { start: false, end: true },
      { start: false, end: true },
    ]);
    expect(outlineDistance(defined(outlines[0], 'outline'), under)).toBeLessThan(0.002);
    expect(outlineDistance(defined(outlines[1], 'outline'), over)).toBeLessThan(0.002);
  });

  test('on a long crop line, the first strand within 0.001 of its length counts, not the nearest', () => {
    // The three strands leave the region at x = 700, 700.8 and 701.3, all within 1.5 px. For the end of the third
    // one the legacy app looks at the first one, which doesn't come within a pixel, so nothing is cut out of it.
    const wide = (top: number, strands: Polylines): DrawnTile => ({
      corners: [
        [0, top],
        [1500, top],
        [1500, top + 100],
        [0, top + 100],
      ],
      strands,
    });
    const { strips, outlines } = trace(
      cropped(
        [
          wide(0, [
            [
              [680, 0],
              [720, 100],
            ],
            [
              [720.8, 0],
              [680.8, 100],
            ],
            [
              [709.3, 0],
              [693.3, 100],
            ],
          ]),
          wide(-100, []),
        ],
        TOP_HALF,
      ),
    );
    expect(strips.map(({ extended }) => extended.end)).toEqual([true, true, true]);
    const recorded = [
      [706.733, -0.411, 698.733, 49.589, 703.867, 50.411, 711.867, 0.411],
      [698.733, 49.589, 696.363, 64.401, 701.497, 65.222, 703.867, 50.411],
    ];
    expect(outlineDistance(defined(outlines[2], 'outline'), recorded)).toBeLessThan(0.002);
  });

  test('a strip that passes over one point twice', () => {
    // It starts and ends at (0, 50) and goes over both times, because it crosses one strip in between. Over a
    // third strand there, the legacy app joins the two parts to one line. Which way round each part is depends
    // on whether it was drawn already.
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
    const recorded = [
      [0.047, 53.63, -8.416, 54.739, -12.445, 58.768, -8.768, 62.445],
      [
        37.674, -1.163, 27.863, 18.46, -0.281, 46.604, 0.595, 47.23, 7.911, 45.766, 32.137, 21.54, 42.326,
        1.163,
      ],
    ];
    expect(outlineDistance(defined(outlines[1], 'outline'), recorded)).toBeLessThan(0.002);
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
    // On the other side there it would be at proportion 0, at 0.785398 radians.
    const end = defined(strands[0]?.[0], 'strand').end;
    expect(end).toMatchObject({ edge: null, proportion: 1, angle: 2.356043, point: { x: 0, y: 0 } });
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
    const { strips, outlines } = trace(drawDesign([square(0, 0, left), square(100, 0, right)]));
    expect(strips.map(({ path }) => path)).toEqual(['0:0 1:1r', '0:1 1:0r', '0:2 1:3r', '0:3 1:2r']);
    // The second strip goes under the first one at (100, 50).
    const recorded = [
      [90.952, 50, -0.747, 77.51, 0.747, 82.49, 100, 52.714],
      [199.253, 17.51, 100, 47.286, 103.525, 48.343, 102.432, 51.985, 200.747, 22.49],
    ];
    expect(outlineDistance(defined(outlines[1], 'outline'), recorded)).toBeLessThan(0.002);
  });

  test('what crosses an end from the next tile is not cut out of it, away from the middle of an edge', () => {
    // 0:1 is cropped away, so what passes over the end of 0:0 is only in tile 1, where it is 1:0. The legacy app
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
                [60, 0],
                [100, 69.7],
              ],
              [
                [60, 100],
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
                [150, 0],
              ],
              [
                [100, 69.7],
                [180, 0],
              ],
              [
                [100, 30.3],
                [190, 0],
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
    expect(strips.map(({ path }) => path)).toEqual(['0:0 1:1', '1:0', '1:2']);
    const recorded = [
      [62.255, -1.294, 57.745, 1.294, 97.745, 70.994, 102.255, 68.406],
      [178.292, -1.96, 115.129, 53.07, 101.936, 71.462, 181.708, 1.96],
    ];
    expect(outlineDistance(defined(outlines[0], 'outline'), recorded)).toBeLessThan(0.002);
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

  test('a strip that has to wait leaves nothing behind', () => {
    // 0:1 finds no partner across the edge and bounces into 0:2. That strip would cross nothing that was
    // decided before, so it waits, and 0:2 goes on in 1:1 instead. In the legacy app 0:2 still counts as
    // bounced and has a crease at the edge, [[86.023], [50, 50]], though 0:1 has a slit there.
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

describe('strands that start and end at the same place on an edge', () => {
  // Like the petals in one of the author's old files. Only the start of such a strand is known at the edge, so
  // nothing goes on where it ends, and it doesn't cross what it meets.
  const PETAL: readonly XY[] = [
    [100, 50],
    [70, 30],
    [70, 70],
    [100, 50],
  ];

  test('next to two strands that cross', () => {
    // The legacy app uses 1:1 twice here, and doesn't open strip view if a petal has petals next to it too.
    const { strips } = trace(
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
    expect(strips.map(({ path, closed }) => ({ path, closed }))).toEqual([
      { path: '0:0 1:1', closed: false },
      { path: '1:0', closed: false },
    ]);
  });

  test('two of them back to back are a loop', () => {
    // The legacy app fails.
    const { strips, outlines } = trace(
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
    expect(strips.map(({ path, closed }) => ({ path, closed }))).toEqual([{ path: '0:0 1:0', closed: true }]);
    expect(outlines).toHaveLength(1);
  });
});
