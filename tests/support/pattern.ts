import { expect } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import type { Motif, TileDef } from '../../src/core/model/tile.ts';
import type { Strand } from '../../src/core/pattern/strand.ts';
import { stopsOf } from '../../src/core/pattern/strand.ts';
import { expectNear, expectPoint, expectSame, expectStrand, LENGTH_TOLERANCE, openText } from './compare.ts';
import type { RecordedMotif, RecordedStrand, RecordedTemplate, XY } from './recordings.ts';

/** Everything about a tile's strands, in the recorded order and direction. */
export function expectStrands(
  actual: readonly Strand[],
  wanted: readonly RecordedStrand[],
  edgeCount: number,
  where: string,
): void {
  expectSame(actual.length, wanted.length, `${where} strand count`);
  wanted.forEach((strand, s) => {
    expectStrand(defined(actual[s], 'strand'), strand, edgeCount, `${where} strand ${s}`);
  });
}

// The shape of what tests/recorder/scenarios/pattern-editor.ts and motifs-*.ts save.

export interface EditorStrand {
  /** Edge, proportion, angle. */
  readonly start: readonly [number, number, number];
  readonly end: readonly [number, number, number];
  readonly corners: readonly XY[];
  readonly stops: readonly (readonly [number, number, 0 | 1])[] | null;
}

/**
 * Rays that are parallel but for rounding meet far outside the tile. The last bit of Math.sin decides where,
 * and Chrome, which made the recordings, rounds it differently than Node does. So more than 10000 px away,
 * compare 8 digits instead of 4 decimals, and from 1e12 px on, where rounding is all there is, nothing but
 * that.
 */
function expectCorner(actual: Point<'tile'>, wanted: XY, where: string): void {
  const away = Math.hypot(...wanted);
  if (away > 1e12) expect(Math.hypot(actual.x, actual.y), where).toBeGreaterThan(1e12);
  else expectPoint(actual, wanted, Math.max(LENGTH_TOLERANCE, away * 1e-8), where);
}

/**
 * The legacy app lists a strand only once on an edge that it starts and ends on. So it doesn't see that a strand
 * crosses itself if both ends are at the same place. In the recordings, that is the Extended Rosette on 3 sides
 * in motifs-regular and the one strand after step 13 of "edge numbers outside the tile" in motifs-custom.
 */
const meetsItself = ({ start, end }: EditorStrand): boolean =>
  start[0] === end[0] && Math.abs(start[1] - end[1]) < 0.001;

/** The recorded order and direction count: they decide how strips are numbered. */
export function expectEditorStrands(
  actual: readonly Strand[],
  wanted: readonly EditorStrand[],
  where: string,
): void {
  expectSame(actual.length, wanted.length, `${where} strand count`);
  wanted.forEach((strand, s) => {
    const mine = defined(actual[s], 'strand');
    const at = `${where} strand ${s}`;
    for (const which of ['start', 'end'] as const) {
      const [edge, proportion, angle] = strand[which];
      expectSame(mine[which].edge, edge, `${at} ${which} edge`);
      expectNear(mine[which].proportion, proportion, 1e-6, `${at} ${which} proportion`);
      expectNear(mine[which].angle, angle, 1e-6, `${at} ${which} angle`);
    }
    expectSame(mine.vertices.length, strand.corners.length + 2, `${at} vertex count`);
    strand.corners.forEach((corner, i) => {
      expectCorner(defined(mine.vertices[i + 1], 'corner'), corner, `${at} corner ${i}`);
    });
    if (!strand.stops) return;
    const stops = stopsOf(mine);
    expectSame(stops.length, strand.stops.length, `${at} stop count`);
    strand.stops.forEach(([x, y, crossing], i) => {
      const stop = defined(stops[i], 'stop');
      expectCorner(stop.point, [x, y], `${at} stop ${i}`);
      const isEnd = i === 0 || i === stops.length - 1;
      expectSame(stop.crossing, crossing === 1 || (isEnd && meetsItself(strand)), `${at} stop ${i} crossing`);
    });
  });
}

export interface EditorTemplate extends RecordedTemplate {
  readonly isSymmetric: boolean;
  readonly isCropped: boolean;
}
export interface EditorMotif {
  readonly name: RecordedMotif['name'];
  readonly param1: number;
  readonly param2: number;
  readonly templates: readonly EditorTemplate[] | null;
}
/** What the pattern editor shows. */
export interface EditorState {
  readonly motif: RecordedMotif['name'];
  readonly sliders?: Readonly<Record<string, number>>;
  readonly form?: {
    readonly selected: readonly number[];
    readonly edges: RecordedTemplate['edges'];
    readonly symmetry: RecordedTemplate['symmetry'];
    readonly start: string;
  };
  readonly templates?: readonly EditorTemplate[];
  readonly strands: readonly EditorStrand[];
  readonly outsideWarning: boolean;
  readonly canConfirm: boolean;
}
export interface EditorAction {
  readonly do: string;
  readonly tile?: number;
  readonly name?: RecordedMotif['name'];
  readonly which?: 1 | 2;
  readonly value?: number | string;
  readonly text?: string;
  readonly interval?: string;
  readonly start?: string;
  readonly span?: string;
  readonly on?: boolean;
}
export interface EditorStep {
  readonly action: EditorAction;
  readonly errors?: readonly string[];
  readonly offered?: readonly RecordedMotif['name'][];
  readonly state?: EditorState;
  /** After Confirm or Close: the tile in the palette, and its copies grouped by what they look like. */
  readonly palette?: PaletteTile;
  readonly placed?: readonly PaletteTile[];
}
interface PaletteTile {
  readonly motif: EditorMotif | null;
  readonly strands: readonly EditorStrand[];
}
export interface EditorSession {
  readonly about: string;
  readonly start: { readonly design: string } | { readonly tiles: readonly unknown[] };
  /** The palette at the start, unless that is a design from the corpus. */
  readonly slfm?: string;
  readonly steps: readonly EditorStep[];
}

/** In the order in which files number them. */
export const MOTIF_KINDS = {
  Star: 'star',
  Rosette: 'rosette',
  'Extended Rosette': 'extendedRosette',
  Hankin: 'hankin',
  Infer: 'infer',
  Custom: 'custom',
} as const satisfies Record<RecordedMotif['name'], Motif['kind']>;

/** Reads a recorded motif the way a file with that motif is opened. `palette` is the text of a file. */
export function importMotif(palette: string, tile: number, motif: EditorMotif): TileDef {
  const file = JSON.parse(palette);
  Object.assign(file.palette[tile], {
    infer: motif.name === 'Infer',
    patternParams: {
      index: Object.keys(MOTIF_KINDS).indexOf(motif.name),
      param1: motif.param1,
      param2: motif.param2,
    },
    customTemplate: motif.templates?.map((template) => ({
      startEdge: template.startEdge,
      endEdge: template.endEdge,
      patternDepth: template.span,
      patternInterval: template.interval,
      startProportion: template.startProportion,
      endProportion: template.endProportion,
      isSymmetric: template.isSymmetric,
      isCropped: template.isCropped,
      symmetrySpec: template.symmetry,
      edgesSpec: template.edges,
      applicableEdges: template.applicableEdges,
      points: template.points.map(([x, y]) => ({
        transform: [
          [1, 0, x],
          [0, 1, y],
          [0, 0, 1],
        ],
      })),
    })),
  });
  return defined(openText(JSON.stringify(file)).design.palette[tile], 'definition');
}
