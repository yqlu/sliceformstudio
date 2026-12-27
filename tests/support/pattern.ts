import { expect } from 'vitest';
import { defined } from '../../src/core/brand.ts';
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

/** Recorded corners that stay when nearly parallel segments are merged, where the legacy app does otherwise. */
const CORNERS_NOW_KEPT: Readonly<Record<string, { readonly corners: readonly number[] }>> = {
  // It compared the headings, 178 and -178 degrees, without wrapping around, and kept the crease.
  'a turn of 3.9 degrees stays if the strand runs in the direction of -x': { corners: [] },
  // It compared each segment with the one before, so an arc could become straight.
  'three turns of 3 degrees the same way all go, although the strand turns by 9 degrees': { corners: [1] },
  // It removed every corner near a slight one, here one of 31 degrees.
  'a corner within 1 px of one that goes, goes too, whatever its turn': { corners: [1, 2] },
};

/**
 * The strand of a case of the scenario motifs-merge after merging, if it isn't the recorded one. Fails if it is
 * the same after all.
 */
export function cornersNowKept(
  about: string,
  before: readonly RecordedStrand[],
  after: readonly RecordedStrand[],
): readonly XY[] | null {
  const now = CORNERS_NOW_KEPT[about];
  if (!now) return null;
  const [was, recorded] = [defined(before[0], 'strand'), defined(after[0], 'strand')];
  expect(now.corners.length, about).not.toBe(recorded.corners.length);
  return [was.start.point, ...now.corners.map((i) => defined(was.corners[i], 'corner')), was.end.point];
}

// The shape of what tests/recorder/scenarios/pattern-editor.ts and motifs-*.ts saved, see recordings.ts.

export interface EditorStrand {
  /** Edge, proportion, angle. */
  readonly start: readonly [number, number, number];
  readonly end: readonly [number, number, number];
  readonly corners: readonly XY[];
  readonly stops: readonly (readonly [number, number, 0 | 1])[] | null;
}

/**
 * px. The legacy app gave mirrored rays that are parallel a corner where rounding made them meet. In the
 * recordings that is always farther away than this, and corners that belong there are much closer.
 */
const NO_CORNER = 1e5;

/**
 * The legacy app lists a strand only once on an edge that it starts and ends on. So it doesn't see that a strand
 * crosses itself if both ends are at the same place. In the recordings, that is the Extended Rosette on 3 sides
 * in motifs-regular and the one strand after step 13 of "edge numbers outside the tile" in motifs-custom.
 */
const meetsItself = ({ start, end }: EditorStrand): boolean =>
  start[0] === end[0] && Math.abs(start[1] - end[1]) < 0.001;

/**
 * The recorded order and direction count: they decide how strips are numbered. Strands whose mirrored rays
 * are parallel have to be as recorded except for the corner that they don't have. Returns how many of those
 * there are.
 */
export function expectEditorStrands(
  actual: readonly Strand[],
  wanted: readonly EditorStrand[],
  where: string,
): number {
  expectSame(actual.length, wanted.length, `${where} strand count`);
  let withoutCorner = 0;
  wanted.forEach((strand, s) => {
    const mine = defined(actual[s], 'strand');
    const at = `${where} strand ${s}`;
    const corners = strand.corners.filter((corner) => Math.hypot(...corner) < NO_CORNER);
    const isParallel = corners.length < strand.corners.length;
    if (isParallel) withoutCorner++;
    for (const which of ['start', 'end'] as const) {
      const [edge, proportion, angle] = strand[which];
      expectSame(mine[which].edge, edge, `${at} ${which} edge`);
      expectNear(mine[which].proportion, proportion, 1e-6, `${at} ${which} proportion`);
      // Without any corner, the strand leaves in another direction.
      if (!isParallel || corners.length > 0) {
        expectNear(mine[which].angle, angle, 1e-6, `${at} ${which} angle`);
      }
    }
    expectSame(mine.vertices.length, corners.length + 2, `${at} vertex count`);
    corners.forEach((corner, i) => {
      expectPoint(defined(mine.vertices[i + 1], 'corner'), corner, LENGTH_TOLERANCE, `${at} corner ${i}`);
    });
    if (!strand.stops || isParallel) return;
    const stops = stopsOf(mine);
    expectSame(stops.length, strand.stops.length, `${at} stop count`);
    strand.stops.forEach(([x, y, crossing], i) => {
      const stop = defined(stops[i], 'stop');
      expectPoint(stop.point, [x, y], LENGTH_TOLERANCE, `${at} stop ${i}`);
      const isEnd = i === 0 || i === stops.length - 1;
      expectSame(stop.crossing, crossing === 1 || (isEnd && meetsItself(strand)), `${at} stop ${i} crossing`);
    });
  });
  return withoutCorner;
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
  readonly template?: number;
  readonly point?: number;
  readonly by?: XY;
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
