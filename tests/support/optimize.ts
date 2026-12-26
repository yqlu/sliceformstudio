import {
  assertNever,
  defined,
  type Result,
  strandIndex,
  type TileDefId,
  type TileId,
} from '../../src/core/brand.ts';
import { singleTile } from '../../src/core/commands/groups.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { identity, type Point } from '../../src/core/geometry/space.ts';
import { alongEdge, distance, type Line } from '../../src/core/geometry/vector.ts';
import { type Design, EMPTY_DESIGN, type ExactTile, type MeasuredTile } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import { isDrawn, type TileDef } from '../../src/core/model/tile.ts';
import type { Task } from '../../src/core/optimize/adjust.ts';
import {
  type Constraint,
  type ConstraintKind,
  type FreeVariable,
  type SegmentRef,
  withSegments,
} from '../../src/core/optimize/constraint.ts';
import { constraintValue, originalOf } from '../../src/core/optimize/evaluate.ts';
import { sameVariable } from '../../src/core/optimize/handles.ts';
import type { Optimized } from '../../src/core/optimize/objective.ts';
import { optimize } from '../../src/core/optimize/optimize.ts';
import type { PickedLine } from '../../src/core/optimize/relation.ts';
import { matchStrands, type Strand, segmentsOf, stopsOf } from '../../src/core/pattern/strand.ts';
import type { StrandTable } from '../../src/core/pattern/strandsIn.ts';
import { openText } from './compare.ts';
import { generateStrands, strandStops } from './drawn.ts';
import type { RecordedMotif, RecordedStrand, XY } from './recordings.ts';

// The shape of what the optimize-* scenarios save.

export interface RecordedSegmentRef {
  readonly group: number;
  readonly tile: number;
  readonly strand: number;
  readonly vertexRange: readonly [number, number];
}
export interface RecordedVariable {
  readonly polygonID: number;
  readonly isCustom: boolean;
  readonly customIdx: number | null;
  readonly customTemplateIdx: number | null;
}
export interface RecordedConstraint {
  readonly displayName: string;
  readonly weight: number;
  readonly param: number | null;
  readonly segments: readonly (RecordedSegmentRef & {
    readonly ends: readonly [XY, XY];
    readonly patternHandles: readonly (RecordedVariable & {
      readonly intersectingIdx: number;
      readonly varied: boolean;
    })[];
  })[];
}
/** NaN and errors are saved as text. */
export type RecordedValue = number | string;
export interface RecordedRun {
  readonly name: string;
  readonly design: string;
  /** Instead of `design`, for files made up by the recorder. */
  readonly slfm?: string;
  readonly constraints: readonly RecordedConstraint[];
  readonly before: { readonly each: readonly RecordedValue[]; readonly weightedSum: RecordedValue };
  readonly outcome: {
    readonly variables: readonly RecordedVariable[];
    readonly start: readonly number[];
    /** null when nothing was varied. */
    readonly firstTry?: { readonly vector: readonly number[]; readonly total: RecordedValue };
    readonly result: readonly number[] | null;
    readonly error?: string;
    readonly applied: readonly number[];
    readonly evaluations: number;
    readonly rejected: number;
  };
  readonly after: { readonly each: readonly RecordedValue[]; readonly weightedSum: RecordedValue } | null;
  readonly tileDefs: readonly {
    readonly polygonID: number;
    readonly motif: RecordedMotif;
    readonly strands: readonly RecordedStrand[];
  }[];
}

/** An opened design with a way from the numbers in recordings to the ids in the model. */
export class LegacyDesign {
  readonly design: Design;
  readonly #stored: StrandTable;
  readonly #defs = new Map<number, TileDef>();

  constructor(slfm: string) {
    const { design, storedStrands } = openText(slfm);
    this.design = design;
    this.#stored = storedStrands;
    const file: { palette: { polygonID: number }[] } = JSON.parse(slfm);
    file.palette.forEach(({ polygonID }, i) => {
      this.#defs.set(polygonID, defined(design.palette[i], 'definition'));
    });
  }

  def(polygonID: number): TileDef {
    return defined(this.#defs.get(polygonID), `tile ${polygonID}`);
  }

  /**
   * The segment that was picked on the canvas. Files list strands in another order than the generators, and
   * some of them the other way round.
   */
  picked({ group, tile, strand, vertexRange: [from, to] }: RecordedSegmentRef): SegmentRef {
    const placed = defined(this.design.groups[group]?.tiles[tile], 'tile');
    const def = defined(
      this.design.palette.find(({ id }) => id === placed.def),
      'definition',
    );
    const stored = defined(this.#stored.get(def.id), 'stored strands');
    const generated = generateStrands(def);
    const index = defined(matchStrands(stored, generated)[strand], 'generated strand');
    const [mine, theirs] = [defined(generated[index], 'strand'), defined(stored[strand], 'strand')];
    const last = stopsOf(theirs).length - 1;
    const [a, b] = runsTheSameWay(mine, theirs) ? [from, to] : [last - to, last - from];
    return { strand: { tile: placed.id, strand: index }, from: a, to: b };
  }

  /**
   * The segment that a legacy search measured. It keeps the number of the picked strand but looks it up after
   * regenerating the motif, so it can be another strand.
   */
  searched({ group, tile, strand, vertexRange: [from, to] }: RecordedSegmentRef): SegmentRef {
    const placed = defined(this.design.groups[group]?.tiles[tile], 'tile');
    return { strand: { tile: placed.id, strand: strandIndex(strand) }, from, to };
  }

  variable({ polygonID, isCustom, customIdx, customTemplateIdx }: RecordedVariable): FreeVariable {
    const def = this.def(polygonID).id;
    return isCustom
      ? {
          kind: 'controlPoint',
          def,
          template: defined(customIdx, 'template'),
          point: defined(customTemplateIdx, 'control point'),
        }
      : { kind: 'motifAngle', def };
  }

  /** The same as someone sets it up in the editor: the picked lines, and what each of their points may do. */
  task(recorded: readonly RecordedConstraint[], design = this.design): Task {
    const handles = recorded.flatMap(({ segments }) =>
      segments.flatMap(({ patternHandles }) =>
        patternHandles.map((handle) => ({ variable: this.variable(handle), isVaried: handle.varied })),
      ),
    );
    // Whatever one constraint lets move, moves for all. Those that keep something have no choice, but list the points.
    const choices = handles.map(({ variable }) => ({
      variable,
      mayMove: handles.some((other) => other.isVaried && sameVariable(other.variable, variable)),
    }));
    const relations = recorded.map((constraint, id) => {
      const { vary: _, ...wish } = this.constraint(constraint, 'picked');
      return { id, ...withSegments(wish, (segment) => this.#pick(segment)) };
    });
    return { design, relations, choices };
  }

  /** As the design was opened. */
  #pick(segment: SegmentRef): PickedLine {
    const { def } = indexDesign(this.design).tile(segment.strand.tile);
    if (!isDrawn(def)) throw new Error('A line of an inferred tile');
    return { segment, def };
  }

  /** `keep` constraints remember the picked segment, also when the search then measures another one. */
  constraint(recorded: RecordedConstraint, measured: 'picked' | 'searched'): Constraint {
    const segments = recorded.segments.map((segment) => this[measured](segment));
    const [first, second] = segments;
    const one = (): readonly [SegmentRef] => [defined(first, 'segment')];
    const two = (): readonly [SegmentRef, SegmentRef] => [...one(), defined(second, 'second segment')];
    const vary: FreeVariable[] = [];
    for (const handle of recorded.segments.flatMap((segment) => segment.patternHandles)) {
      const variable = this.variable(handle);
      if (handle.varied && !vary.some((other) => sameVariable(other, variable))) vary.push(variable);
    }
    const base = { weight: recorded.weight, vary };
    const original = (kind: 'keepGradient' | 'keepLength' | 'keepAngle') => {
      const [a, b] = recorded.segments.map((segment) => this.picked(segment));
      const from = defined(a, 'segment');
      return unwrap(
        kind === 'keepAngle'
          ? originalOf(this.design, { kind, segments: [from, defined(b, 'second segment')] })
          : originalOf(this.design, { kind, segments: [from] }),
      );
    };
    const target = () => defined(recorded.param, 'target');
    const kind = defined(KINDS[recorded.displayName], recorded.displayName);
    switch (kind) {
      case 'parallel':
      case 'perpendicular':
      case 'collinear':
      case 'equalLength':
      case 'bisect':
        return { ...base, kind, segments: two() };
      case 'keepGradient':
      case 'keepLength':
        return { ...base, kind, segments: one(), original: original(kind) };
      case 'keepAngle':
        return { ...base, kind, segments: two(), original: original(kind) };
      case 'gradientOf':
      case 'lengthOf':
        return { ...base, kind, segments: one(), target: target() };
      case 'angleOf':
      case 'lengthRatio':
      case 'lengthDifference':
        return { ...base, kind, segments: two(), target: target() };
      default:
        return assertNever(kind);
    }
  }
}

const KINDS: Readonly<Record<string, Constraint['kind']>> = {
  Parallel: 'parallel',
  Perpendicular: 'perpendicular',
  Collinear: 'collinear',
  'Equal length': 'equalLength',
  Bisect: 'bisect',
  'Const Gradient': 'keepGradient',
  'Const Length': 'keepLength',
  'Const Angle': 'keepAngle',
  'Angle of': 'angleOf',
  'Gradient of': 'gradientOf',
  'Length of': 'lengthOf',
  'Length ratio of': 'lengthRatio',
  'Length diff of': 'lengthDifference',
};

function runsTheSameWay(a: Strand, b: Strand): boolean {
  const [from, to] = [defined(b.vertices[0], 'vertex'), defined(b.vertices.at(-1), 'vertex')];
  const start = defined(a.vertices[0], 'vertex');
  return Math.hypot(start.x - from.x, start.y - from.y) < Math.hypot(start.x - to.x, start.y - to.y);
}

export function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(`Failed: ${JSON.stringify(result.error)}`);
  return result.value;
}

export const CONSTRAINT_KINDS = [
  'parallel',
  'perpendicular',
  'collinear',
  'equalLength',
  'bisect',
  'angleOf',
  'lengthRatio',
  'lengthDifference',
  'keepAngle',
  'keepLength',
  'lengthOf',
  'keepGradient',
  'gradientOf',
] as const satisfies readonly ConstraintKind[];

/** A piece of a strand between two neighbouring stops. `at` holds three numbers from 0 to 1. */
export function pickSegment(design: Design, at: readonly number[]): SegmentRef {
  const pick = <T>(items: readonly T[], i: number) =>
    defined(items[Math.floor((at[i] ?? 0) * items.length)], 'choice');
  const tile = pick(allTiles(design), 0);
  const strands = strandStops(defOf(design, tile.def));
  const strand = pick([...strands.keys()], 1);
  const from = pick([...defined(strands[strand], 'strand').stops.keys()].slice(1), 2) - 1;
  return { strand: { tile: tile.id, strand: strandIndex(strand) }, from, to: from + 1 };
}

/** `value` is the target, or what to hold on to. */
export function makeConstraint(
  kind: ConstraintKind,
  [a, b]: readonly [SegmentRef, SegmentRef],
  value: number,
  vary: readonly FreeVariable[] = [],
): Constraint {
  const base = { weight: 1, vary };
  switch (kind) {
    case 'keepGradient':
    case 'keepLength':
      return { ...base, kind, segments: [a], original: value };
    case 'gradientOf':
    case 'lengthOf':
      return { ...base, kind, segments: [a], target: value };
    case 'keepAngle':
      return { ...base, kind, segments: [a, b], original: value };
    case 'angleOf':
    case 'lengthRatio':
    case 'lengthDifference':
      return { ...base, kind, segments: [a, b], target: value };
    default:
      return { ...base, kind, segments: [a, b] };
  }
}

/** Runs the optimizer and gives the design its motifs. */
export function optimized(design: Design, constraints: readonly Constraint[]) {
  const { motifs, constraints: after } = unwrap(optimize(design, constraints));
  return { design: withMotifs(design, motifs), motifs, constraints: after };
}
export const valuesOf = (design: Design, constraints: readonly Constraint[]): readonly number[] =>
  constraints.map((constraint) => unwrap(constraintValue(design, constraint)));

/** What the setMotifs command does. */
export function withMotifs(design: Design, motifs: Optimized['motifs']): Design {
  const changed = new Map(motifs.map(({ def, motif }) => [def, motif]));
  return {
    ...design,
    palette: design.palette.map((def) => ({ ...def, motif: changed.get(def.id) ?? def.motif })),
  };
}
/** How far the strands of a definition leave the tile at most, in px. */
export function farthestOutside(def: TileDef): number {
  const outline = shapeVertices(def.shape);
  const points = generateStrands(def).flatMap(({ vertices }) =>
    segmentsOf(vertices).flatMap((piece) =>
      Array.from({ length: 21 }, (_, i) => alongEdge(piece, Math.min(0.999, Math.max(0.001, i / 20)))),
    ),
  );
  const outside = points.filter((point) => !contains(outline, point));
  return Math.max(
    0,
    ...outside.map((point) => Math.min(...shapeEdges(def.shape).map((edge) => distanceTo(edge, point)))),
  );
}

export function distanceTo([from, to]: Line<'tile'>, point: Point<'tile'>): number {
  const [x, y] = [to.x - from.x, to.y - from.y];
  const along = ((point.x - from.x) * x + (point.y - from.y) * y) / (x * x + y * y);
  const t = Math.max(0, Math.min(1, along));
  return distance(point, { x: from.x + t * x, y: from.y + t * y });
}

/** A design with one copy of one definition. */
export function withOneTile(def: TileDef): { readonly design: Design; readonly tile: TileId } {
  const { tile, group } = singleTile(def, identity(), () => 'only');
  return { tile, design: { ...EMPTY_DESIGN, palette: [def], groups: [group] } };
}

export const defOf = (design: Design, id: TileDefId): TileDef =>
  defined(
    design.palette.find((def) => def.id === id),
    'definition',
  );

export const allTiles = (design: Design) =>
  design.groups.flatMap((group): readonly (MeasuredTile | ExactTile)[] => group.tiles);
