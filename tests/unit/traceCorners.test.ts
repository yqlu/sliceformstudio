// Strips that cross close to a corner or an end of a strand. The legacy app leaves out crossings within 1% of
// those. Then the strips get no slits there and can't be put together, and others end up on the wrong level.
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { type Strand, type StrandEnd, segmentsOf } from '../../src/core/pattern/strand.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { randomDesign } from '../support/randomDesign.ts';
import { corpusText, DESIGNS, type XY } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';
import { type DrawnTile, drawDesign } from '../support/traceDrawing.ts';

const CORNERS: DrawnTile['corners'] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];
type Polyline = readonly XY[];

function trace(...strands: readonly Polyline[]) {
  const { design, strands: table } = drawDesign([{ corners: CORNERS, strands }]);
  return defined(traceAll(design, table)[0], 'group');
}

/** How many slits each strip has. */
const slitCounts = (...strands: readonly Polyline[]): readonly number[] =>
  trace(...strands).strips.map(({ lengths }) =>
    lengths.reduce((sum, segment) => sum + segment.length - 1, 0),
  );

/** px from the corner to the strand that it is next to, on either side of it. */
const CLOSE = [-0.6, -0.4, -1e-9, 0, 1e-9, 0.4, 0.6];
const LEVEL: Polyline = [
  [0, 50],
  [100, 50],
];

describe('a strand with a corner next to another strand', () => {
  test('crosses it once if it goes on to the other side', () => {
    for (const away of CLOSE) {
      const bent: Polyline = [
        [30, 0],
        [50, 50 + away],
        [90, 100],
      ];
      expect(slitCounts(LEVEL, bent), `${away} px`).toEqual([1, 1]);
      expect(slitCounts(bent.toReversed(), LEVEL), `${away} px, reversed`).toEqual([1, 1]);
    }
  });

  test('has the slit where the crease is, if they are at the same place', () => {
    const [level, bent] = trace(LEVEL, [
      [20, 0],
      [20, 50],
      [70, 100],
    ]).strips;
    expect(level?.lengths).toEqual([[20, 80]]);
    expect(bent?.lengths).toEqual([[50, 0], [Number(Math.hypot(50, 50).toFixed(6))]]);
  });

  test('does not cross it if it only touches it, or sticks out by less than 1%', () => {
    for (const away of CLOSE.filter((away) => away < 0.5)) {
      const arch: Polyline = [
        [0, 0],
        [50, 50 + away],
        [100, 0],
      ];
      expect(slitCounts(LEVEL, arch), `${away} px`).toEqual([0, 0]);
    }
  });

  test('crosses it twice if it sticks out further, on whichever side of the corner that is', () => {
    const arch = (away: number, right: number): Polyline => [
      [0, 0],
      [50, 50 + away],
      [right, 0],
    ];
    expect(slitCounts(LEVEL, arch(5, 100))).toEqual([2, 2]);
    // 0.6 px and 7 px from the corner.
    const flat: Polyline = [
      [0, 49],
      [50, 50.3],
      [90, 0],
    ];
    expect(slitCounts(LEVEL, flat)).toEqual([2, 2]);
  });

  test('crosses it once if both of them bend there', () => {
    const one: Polyline = [
      [20, 0],
      [50, 50],
      [20, 100],
    ];
    for (const x of CLOSE) {
      for (const y of CLOSE) {
        const other: Polyline = [
          [0, 50],
          [50 + x, 50 + y],
          [100, 20],
        ];
        expect(slitCounts(one, other), `${x}, ${y}`).toEqual([1, 1]);
      }
    }
    // Close to the first corner, the other strand looks straight, as if it came back out on the same side.
    const bent: Polyline = [
      [40, 0],
      [50, 50],
      [100, 70],
    ];
    const other: Polyline = [
      [0, 20],
      [50.6, 50.2],
      [100, 20],
    ];
    expect(slitCounts(bent, other)).toEqual([1, 1]);
  });
});

test('of two strips that cross there, only the one that goes over is drawn', () => {
  // A corner less than a pixel from where a strip goes under is not a place where it passes over itself.
  for (const away of CLOSE) {
    const bent: Polyline = [
      [30, 0],
      [50, 50 + away],
      [90, 100],
    ];
    for (const strands of [
      [LEVEL, bent],
      [bent, LEVEL],
    ]) {
      const { design, strands: table } = drawDesign([{ corners: CORNERS, strands }]);
      const traced = defined(traceAll(design, table)[0], 'group');
      const [crossing] = defined(traced.strands.values().next().value?.[0], 'strand').crossings;
      const { x, y } = defined(crossing, 'crossing').point;
      // The tile's origin is in the middle.
      const at = { x: x + 50, y: y + 50 };
      const drawn = outlineStrips(design, traced).map((outline) =>
        outline.some((polygon) => contains(polygon, at)),
      );
      expect(drawn, `${away} px`).toEqual(traced.strips.map(({ startsOver }) => startsOver));
    }
  }
});

test('strands that cross right before the edge where they end', () => {
  // They end 0.2 px from each other, and an edge only counts them as crossing within 0.001 of its length.
  const { strips } = trace(
    [
      [30, 0],
      [50.1, 100],
    ],
    [
      [70, 0],
      [49.9, 100],
    ],
  );
  expect(strips.map(({ extended, lengths }) => [extended.end, lengths[0]?.length])).toEqual([
    [true, 2],
    [true, 2],
  ]);
});

test('strands that start at one place of an edge cross only there, also if they bend right after it', () => {
  // Some designs have corners less than 0.001 px from the edge.
  const mirrored = (line: Polyline): Polyline => line.map(([x, y]) => [100 - x, y]);
  const line: Polyline = [
    [50, 0],
    [49.9993, 0.0005],
    [20, 100],
  ];
  expect(slitCounts(line, mirrored(line))).toEqual([1, 1]);
});

test('strands that lie on top of each other for a stretch get no slits at either end of it', () => {
  for (const right of [20, 80]) {
    const other: Polyline = [
      [0, 20],
      [30, 50],
      [60, 50],
      [100, right],
    ];
    expect(slitCounts(LEVEL, other)).toEqual([0, 0]);
  }
});

/** Whether two strands lie on top of each other for a stretch. Where they cross is anyone's guess then. */
const runTogether = (one: Strand, other: Strand): boolean =>
  segmentsOf(one.vertices).some((a) =>
    segmentsOf(other.vertices).some((b) => {
      const shared = [
        ...a.filter((p) => distanceToSegment(p, b) < 0.01),
        ...b.filter((p) => distanceToSegment(p, a) < 0.01),
      ];
      return shared.some((p) => shared.some((q) => distance(p, q) > 0.1));
    }),
  );

describe('two strands cross an odd number of times if their ends take turns around the tile', () => {
  /** Counts the pairs, and those that cross. */
  function expectTurns(design: Design, strands: StrandTable): { pairs: number; crossing: number } {
    const seen = { pairs: 0, crossing: 0 };
    const uncropped = { ...design, crop: { ...design.crop, enabled: false } };
    for (const traced of traceAll(uncropped, strands)) {
      for (const [tile, own] of traced.strands) {
        own.forEach((one, i) => {
          own.slice(i + 1).forEach((other, more) => {
            const j = i + 1 + more;
            const around = ({ edge, proportion }: StrandEnd) => defined(edge, 'edge') + 1 - proportion;
            const [from = 0, to = 0] = [around(one.start), around(one.end)].sort((a, b) => a - b);
            const others = [around(other.start), around(other.end)];
            // Those at the same place cross there, or not, depending on what is across the edge.
            if (others.some((at) => Math.min(Math.abs(at - from), Math.abs(at - to)) < 0.002)) return;
            if (runTogether(one, other)) return;
            const takeTurns = others.filter((at) => at > from && at < to).length === 1;
            const crossings = one.crossings.filter((crossing) => crossing.other === j).length;
            expect(crossings % 2 === 1, `${tile}, strands ${i} and ${j}`).toBe(takeTurns);
            expect(other.crossings.filter((crossing) => crossing.other === i)).toHaveLength(crossings);
            seen.pairs++;
            seen.crossing += Number(takeTurns);
          });
        });
      }
    }
    return seen;
  }

  test('in all designs', () => {
    const counts = DESIGNS.map((name) => {
      const { design, storedStrands } = openStored(corpusText(name));
      return expectTurns(design, storedStrands);
    });
    expect(counts.reduce((sum, { crossing }) => sum + crossing, 0)).toBeGreaterThan(10_000);
  });

  test('in random designs', async () => {
    let crossing = 0;
    await fc.assert(
      fc.property(randomDesign, ({ design, strands }) => {
        crossing += expectTurns(design, strands).crossing;
      }),
      { numRuns: 1000, seed: 1 },
    );
    expect(crossing).toBeGreaterThan(1000);
  });
});
