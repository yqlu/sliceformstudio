import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex, tileDefId } from '../../src/core/brand.ts';
import { exactLength, UNIT } from '../../src/core/exact/length.ts';
import { piFraction } from '../../src/core/exact/ring.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { snapToRange } from '../../src/core/model/parameterRange.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import type { Motif, TileShape } from '../../src/core/model/tile.ts';
import { extendedRosetteStrands } from '../../src/core/pattern/extendedRosette.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { defaultMotif, MOTIF_PARAMETERS } from '../../src/core/pattern/parameters.ts';
import { rosetteStrands } from '../../src/core/pattern/rosette.ts';
import type { Strand } from '../../src/core/pattern/strand.ts';
import { expectPoint, openCorpus, openText } from '../support/compare.ts';
import { type EditorStrand, expectEditorStrands } from '../support/pattern.ts';
import { recordedScenario, type XY } from '../support/recordings.ts';

const draw = (shape: TileShape, motif: Motif) => generateStrands({ id: tileDefId('tile'), shape, motif });

interface RegularRecording {
  readonly slfm: string;
  readonly motifs: readonly {
    readonly sides: number;
    readonly motif: 'Star' | 'Rosette' | 'Extended Rosette';
    readonly angle: Range;
    readonly depth: Range;
    readonly initial: readonly [number, number];
    readonly drawings: readonly {
      readonly at: 'default' | 'min' | 'max' | 'between';
      readonly angle: number;
      /** [asked for, drawn]. null when the legacy app threw. */
      readonly depths: readonly (readonly [number, number | null])[];
      readonly strands: readonly { readonly drawnDepth: number; readonly strands: readonly EditorStrand[] }[];
    }[];
  }[];
}
interface Range {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}
const REGULAR_KINDS = {
  Star: 'star',
  Rosette: 'rosette',
  'Extended Rosette': 'extendedRosette',
} as const;

/** How many edges further on every strand ends. */
function spanOf(strands: readonly Strand[], sides: number): number {
  const spans = new Set(
    strands.map(({ start, end }) => (Number(end.edge) - Number(start.edge) + sides) % sides),
  );
  expect(spans.size).toBe(1);
  return defined([...spans][0], 'span');
}

/** Recorded drawings that differ, because the legacy app gave parallel rays a corner about 10^6 px away. */
const parallel: string[] = [];

describe('Star, Rosette and Extended Rosette', () => {
  const recording = recordedScenario<RegularRecording>('motifs-regular');
  const { palette } = openText(recording.slfm).design;
  const shapeOf = (sides: number) =>
    defined(palette.find((def) => shapeVertices(def.shape).length === sides)?.shape, 'polygon');

  test.each(recording.motifs)(
    '$motif on $sides sides',
    ({ sides, motif, angle, depth, initial, drawings }) => {
      const kind = REGULAR_KINDS[motif];
      const shape = shapeOf(sides);
      const ranges = MOTIF_PARAMETERS[kind](sides);
      const { value, ...limits } = angle;
      expect(ranges.angle).toEqual({ initial: value, ...limits });
      expect(ranges.depth).toEqual({
        initial: depth.value,
        min: depth.min,
        max: depth.max,
        step: depth.step,
      });
      expect(defaultMotif(kind, shape)).toEqual({ kind, angle: initial[0], depth: initial[1] });

      for (const drawing of drawings) {
        const at = {
          default: initial[0],
          min: angle.min,
          max: angle.max,
          between: angle.min + 0.37 * (angle.max - angle.min),
        };
        expect(snapToRange(ranges.angle, at[drawing.at])).toBe(drawing.angle);
        for (const [asked, drawn] of drawing.depths) {
          const strands = draw(shape, { kind, angle: degrees(drawing.angle), depth: asked });
          const where = `${motif} on ${sides} sides at ${drawing.angle}, depth ${asked}`;
          if (drawn === null) {
            expect(strands, where).toEqual([]);
            continue;
          }
          expect(strands, where).toHaveLength(sides);
          expect(spanOf(strands, sides), where).toBe(drawn);
          const recorded = drawing.strands.find((s) => s.drawnDepth === drawn);
          if (recorded && expectEditorStrands(strands, recorded.strands, where) > 0) parallel.push(where);
        }
      }
    },
  );

  test('the recorded ones with mirrored rays that never meet', () => {
    expect(parallel).toEqual([
      'Extended Rosette on 6 sides at 30, depth 2',
      'Extended Rosette on 8 sides at 22.5, depth 2',
    ]);
  });
});

describe('a mirrored strand', () => {
  const square: TileShape = { kind: 'regular', sides: 4 };
  /** From the bottom of a square, 50 px wide, to its left side. That is mirrored in a diagonal. x points left. */
  const cornersOf = (...controlPoints: readonly Point<'edge'>[]) => {
    const [strand] = draw(square, {
      kind: 'custom',
      templates: [
        {
          edges: {
            kind: 'manual',
            pairs: [{ start: edgeIndex(0, 4), end: edgeIndex(1, 4), flipped: false }],
          },
          startOffset: 0,
          endOffset: 0,
          symmetry: 'mirrorExtend',
          controlPoints,
        },
      ],
    });
    // Adding 0 turns -0 into 0.
    return defined(strand, 'strand')
      .vertices.slice(1, -1)
      .map(({ x, y }) => [x + 0, y + 0]);
  };

  test('has a corner where its last segment meets the mirror image', () => {
    expect(cornersOf({ x: 0, y: 0.3 })).toEqual([[0, 0]]);
    expect(cornersOf({ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.3 })).toHaveLength(3);
  });

  test('has no such corner if they are parallel, and goes straight on from the points before', () => {
    // The last control point only gives the direction, here along the diagonal.
    expect(cornersOf({ x: -0.3, y: 0.3 })).toEqual([]);
    expect(cornersOf({ x: 0, y: 0.1 }, { x: -0.2, y: 0.3 })).toEqual([
      [0, 20],
      [-20, 0],
    ]);
  });

  test('has one far away if they are nearly parallel, which is outside the tile', () => {
    const [[x = 0, y = 0] = []] = cornersOf({ x: -0.3, y: 0.301 });
    expect(Math.hypot(x, y)).toBeGreaterThan(1000);
  });
});

describe('the deepest strands are those that Chrome draws, in every browser', () => {
  const { motifs } = recordedScenario<{
    readonly motifs: readonly {
      readonly motif: 'Rosette' | 'Extended Rosette';
      readonly sides: number;
      /** [angle, limit]: from this angle on, up to the next one. */
      readonly limits: readonly (readonly [number, number])[];
    }[];
  }>('motifs-depth-limits');

  test.each(motifs)('$motif on $sides sides', ({ motif, sides, limits }) => {
    const { angle } = MOTIF_PARAMETERS[REGULAR_KINDS[motif]](sides);
    const generate = motif === 'Rosette' ? rosetteStrands : extendedRosetteStrands;
    const drawn: [number, number][] = [];
    for (let i = Math.floor(angle.min * 100); i <= Math.ceil(angle.max * 100); i++) {
      const at = snapToRange(angle, i / 100);
      const [first] = generate(sides, degrees(at), Number.POSITIVE_INFINITY);
      // Limits of a triangle or a square can go all the way round.
      const limit = limits.findLast(([from]) => from <= at)?.[1] ?? Number.NaN;
      const wanted = limit < 0 ? undefined : limit % sides;
      if (first?.end.edge !== wanted) drawn.push([at, first?.end.edge ?? -1]);
    }
    // The end of this slider is 60 up to rounding. Chrome draws depth 6 at 60 and 5 at the end, where it is 6
    // now as well.
    expect(drawn).toEqual(motif === 'Extended Rosette' && sides === 18 ? [[60.00000000000001, 6]] : []);
  });

  test('a Rosette on 12 sides at 15 degrees has depth 5 when 6 is chosen', () => {
    const shape: TileShape = { kind: 'regular', sides: 12 };
    const spans = [14.99, 15, 15.01].map((angle) =>
      spanOf(draw(shape, { kind: 'rosette', angle: degrees(angle), depth: 6 }), 12),
    );
    expect(spans).toEqual([6, 5, 5]);
  });
});

interface HankinTile {
  readonly about?: string;
  readonly polygonID: number;
  readonly vertices: readonly XY[];
  readonly cases: readonly {
    readonly angle: number;
    readonly offset: number;
    readonly strands: readonly EditorStrand[];
    readonly errors?: readonly string[];
  }[];
}

/**
 * Here, some rays lead exactly to where another one starts. In the recording, a rounding error of 10^-7 px says that
 * they miss it, and nothing is drawn. At 29.99 degrees everything is there.
 */
const DRAWN_NOW = 'tile 16 trapezoid at 30, ';

describe('Hankin', () => {
  const recording = recordedScenario<{
    readonly constructed: { readonly slfm: string; readonly tiles: readonly HankinTile[] };
    readonly palettes: readonly { readonly design: string; readonly tiles: readonly HankinTile[] }[];
  }>('motifs-hankin');
  const palettes = [
    {
      design: 'constructed',
      tiles: recording.constructed.tiles,
      opened: openText(recording.constructed.slfm),
    },
    ...recording.palettes.map(({ design, tiles }) => ({ design, tiles, opened: openCorpus(design) })),
  ];

  test.each(palettes)('$design', ({ tiles, opened }) => {
    expect(opened.design.palette).toHaveLength(tiles.length);
    tiles.forEach(({ about, vertices, cases }, t) => {
      const { shape } = defined(opened.design.palette[t], 'definition');
      vertices.forEach((at, v) => {
        expectPoint(defined(shapeVertices(shape)[v], 'vertex'), at, 1e-6, `tile ${t}`);
      });
      for (const { angle, offset, strands } of cases) {
        const drawn = draw(shape, { kind: 'hankin', angle: degrees(angle), offset });
        const where = `tile ${t} ${about ?? ''} at ${angle}, offset ${offset}`;
        if (!where.startsWith(DRAWN_NOW)) {
          expectEditorStrands(drawn, strands, where);
          continue;
        }
        expect(strands).toEqual([]);
        expect(drawn.map(({ vertices }) => vertices.length)).toEqual([2, 2, 2, 2]);
        expect(drawn.map(connected)).toEqual(
          draw(shape, { kind: 'hankin', angle: degrees(29.99), offset }).map(connected),
        );
      }
    });
  });

  test('draws a strand to the middle of an edge where another one starts', () => {
    // A triangle with sides of 1, φ and φ, which is common in tilings with pentagons. At 36 degrees, the rays from the
    // long sides lead to the middle of the short one.
    const phi = exactLength(0, [{ coeff: 1, angle: piFraction(1, 5) }]);
    const triangle: TileShape = {
      kind: 'exact',
      angles: [2, 2, 1].map((num) => piFraction(num, 5)),
      lengths: [UNIT, phi, phi],
    };
    const at = (angle: number) => draw(triangle, { kind: 'hankin', angle: degrees(angle), offset: 0 });
    expect(at(36).map(connected)).toEqual(['1-2', '0-2', '0-1']);
    expect(at(36).map(({ vertices }) => vertices.length)).toEqual([3, 2, 2]);
    expect(at(35.99).map(connected)).toEqual(['1-2', '0-2', '0-1']);
    // Any steeper and they miss it.
    expect(at(36.01)).toEqual([]);
  });
});

const connected = ({ start, end }: Strand) => `${start.edge}-${end.edge}`;
