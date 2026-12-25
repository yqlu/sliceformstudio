import { describe, expect, test } from 'vitest';
import { defined, degrees, tileDefId } from '../../src/core/brand.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import type { Motif, TileShape } from '../../src/core/model/tile.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { defaultMotif, MOTIF_PARAMETERS, snapToRange } from '../../src/core/pattern/parameters.ts';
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

/**
 * The depth is a floor of a number that is whole at some angles, the default ones among them. There the last
 * bit of Math.sin decides, in which Chrome and Node differ. Chrome made the recordings: it draws depth 2 for
 * an Extended Rosette on a square at 90 degrees, and 9 on 16 sides at 22.5 degrees. Node 24 on Windows
 * draws 3 and 8.
 */
function depthsNearby(
  shape: TileShape,
  kind: (typeof REGULAR_KINDS)[keyof typeof REGULAR_KINDS],
  angle: number,
  depth: number,
): readonly number[] {
  const sides = shapeVertices(shape).length;
  return [-1e-9, 1e-9]
    .map((off) => spanOf(draw(shape, { kind, angle: degrees(angle + off), depth }), sides))
    .sort((a, b) => a - b);
}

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
          const drawnHere = spanOf(strands, sides);
          if (drawnHere !== drawn) {
            expect(
              [drawnHere, drawn].sort((a, b) => a - b),
              where,
            ).toEqual(depthsNearby(shape, kind, drawing.angle, asked));
            continue;
          }
          const recorded = drawing.strands.find((s) => s.drawnDepth === drawn);
          if (recorded) expectEditorStrands(strands, recorded.strands, where);
        }
      }
    },
  );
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
        expectEditorStrands(drawn, strands, `tile ${t} ${about ?? ''} at ${angle}, offset ${offset}`);
      }
    });
  });
});
