// Figures from the papers about this app: Lu and Demaine, Bridges 2015 ("2015") and Symmetry: Culture and
// Science 26(2), 2015 ("journal").
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import type { XY } from '../support/recordings.ts';
import { traceAll } from '../support/trace.ts';
import { type DrawnTile, drawDesign } from '../support/traceDrawing.ts';

const box = (left: number, top: number, right: number, bottom: number): readonly XY[] => [
  [left, top],
  [right, top],
  [right, bottom],
  [left, bottom],
];

/** The strips of a drawing, with the names that the figure gives to strands. */
function trace(tiles: readonly DrawnTile[], names: readonly (readonly string[])[] = []) {
  const { design, strands } = drawDesign(tiles);
  const [group] = traceAll(design, strands);
  return defined(group, 'group').strips.map(({ path, closed, lengths }) => ({
    closed,
    lengths: lengths.map((segment) => segment.map((length) => Math.round(length * 1e4) / 1e4)),
    names: path
      .map(({ strand }) => names[Number(strand.tile.slice('tile '.length))]?.[strand.strand] ?? '?')
      .sort()
      .join(''),
  }));
}

describe('2015 Fig. 4: which strands go on in which across an edge', () => {
  // Measured in the docs' version of the figure, where the edge runs from x = 45 to 850 at y = 254.
  const above: Readonly<Record<string, readonly [XY, XY]>> = {
    a: [
      [65, 75],
      [183, 254],
    ],
    b: [
      [243, 75],
      [286, 254],
    ],
    c: [
      [309, 75],
      [286, 254],
    ],
    d: [
      [451, 75],
      [409, 254],
    ],
    e: [
      [608, 75],
      [522, 254],
    ],
    f: [
      [706, 75],
      [750, 254],
    ],
    g: [
      [796, 75],
      [750, 254],
    ],
  };
  const below: Readonly<Record<string, readonly [XY, XY]>> = {
    v: [
      [183, 254],
      [90, 434],
    ],
    w: [
      [286, 254],
      [248, 434],
    ],
    x: [
      [286, 254],
      [330, 434],
    ],
    y: [
      [522, 254],
      [482, 434],
    ],
    z: [
      [522, 254],
      [592, 434],
    ],
  };
  const matches = (upper: readonly string[], lower: readonly string[]) =>
    trace(
      [
        { corners: box(45, 75, 850, 254), strands: upper.map((name) => defined(above[name], name)) },
        { corners: box(45, 254, 850, 434), strands: lower.map((name) => defined(below[name], name)) },
      ],
      [upper, lower],
    )
      .map((strip) => strip.names)
      .sort();

  test('as in the paper', () => {
    expect(matches(['a', 'b', 'c', 'd', 'e'], ['v', 'w', 'x', 'y', 'z'])).toEqual([
      'av',
      'bx',
      'cw',
      'd',
      'ey',
      'z',
    ]);
  });

  test('with the bounce that the docs add', () => {
    expect(matches(['a', 'b', 'c', 'd', 'e', 'f', 'g'], ['v', 'w', 'x', 'y', 'z'])).toEqual([
      'av',
      'bx',
      'cw',
      'd',
      'ey',
      'fg',
      'z',
    ]);
  });

  test('whatever the order of the strands', () => {
    expect(matches(['g', 'e', 'c', 'a', 'f', 'd', 'b'], ['z', 'x', 'v', 'y', 'w'])).toEqual([
      'av',
      'bx',
      'cw',
      'd',
      'ey',
      'fg',
      'z',
    ]);
  });
});

describe('2015 Fig. 5: three ways to join lengths across an edge', () => {
  const LEFT = box(-45, -50, 0, 50);
  const RIGHT = box(0, -50, 55, 50);
  /** 0.9 and 1.1 edge units long. */
  const lengthsOf = (left: DrawnTile['strands'], right: DrawnTile['strands']) =>
    defined(
      trace([
        { corners: LEFT, strands: left },
        { corners: RIGHT, strands: right },
      ])[0],
      'strip',
    ).lengths.map((segment) => segment.map((length) => length / 50));

  const straight: readonly [readonly XY[], readonly XY[]] = [
    [
      [-45, 0],
      [0, 0],
    ],
    [
      [0, 0],
      [55, 0],
    ],
  ];

  test('a slit where it crosses another strip', () => {
    const other: readonly [readonly XY[], readonly XY[]] = [
      [
        [-20, -50],
        [0, 0],
      ],
      [
        [0, 0],
        [20, 50],
      ],
    ];
    expect(lengthsOf([straight[0], other[0]], [straight[1], other[1]])).toEqual([[0.9, 1.1]]);
  });

  test('nothing where it runs straight on', () => {
    expect(lengthsOf([straight[0]], [straight[1]])).toEqual([[2]]);
  });

  test('a crease where it turns', () => {
    const turning: readonly XY[] = [
      [0, 0],
      [33, 44],
    ];
    const [strip] = trace([
      { corners: LEFT, strands: [straight[0]] },
      { corners: box(0, -50, 33, 50), strands: [turning] },
    ]);
    expect(strip?.lengths).toEqual([[45], [55]]);
  });
});

test('journal Fig. 13: a closed loop with six sides gives seven segments', () => {
  // Six triangles around a point, every second one mirrored. In each, one strand cuts off the corner in the
  // middle and another one crosses it, not halfway.
  const at = (radius: number, sixths: number): XY => [
    radius * Math.cos((sixths * Math.PI) / 3),
    radius * Math.sin((sixths * Math.PI) / 3),
  ];
  const between = (a: XY, b: XY, t: number): XY => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  const triangles = Array.from({ length: 6 }, (_, i): DrawnTile => {
    const [first, second] = [i, i + 1];
    // The edge that this triangle shares with its mirror image.
    const [mirror, plain] = i % 2 === 0 ? [first, second] : [second, first];
    return {
      corners: [[0, 0], at(50, first), at(50, second)],
      strands: [
        [at(25, first), at(25, second)],
        [between(at(50, mirror), at(50, plain), 0.5), at(10, mirror)],
      ],
    };
  });
  const strips = trace(triangles);
  const [loop, ...others] = strips.filter((strip) => strip.closed);
  expect(others).toEqual([]);
  const [first = []] = loop?.lengths ?? [];
  const [a = 0, b = 0] = first;
  expect(a + b).toBeCloseTo(25, 3);
  expect(Math.abs(a - b)).toBeGreaterThan(1);
  expect(loop?.lengths).toEqual([
    [a, b],
    [b, a],
    [a, b],
    [b, a],
    [a, b],
    [b, a],
    [a, b],
  ]);
});
