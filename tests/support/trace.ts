import { expect } from 'vitest';
import {
  colorGroupId,
  defined,
  edgeIndex,
  groupId,
  hexColor,
  strandIndex,
  type TileDefId,
  type TileId,
  tileId,
} from '../../src/core/brand.ts';
import type { Affine, Space } from '../../src/core/geometry/space.ts';
import { mergeSameColors } from '../../src/core/model/colors.ts';
import type { ColorGroup, CropPoint, Design, MeasuredGroup, StrandRef } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import type { StrandSpec } from '../../src/core/pattern/strand.ts';
import type { ImportedDesign } from '../../src/core/slfm/importSlfm.ts';
import { findPaintedPieces } from '../../src/core/slfm/paintedPieces.ts';
import type { CutLine, StripOutline, TracedGroup } from '../../src/core/trace/strip.ts';
import { strandsToTrace } from '../../src/core/trace/tileStrands.ts';
import { type StrandTable, traceGroup } from '../../src/core/trace/traceGroup.ts';
import { type TracedStrip, traceStrips } from '../../src/core/trace/traceStrips.ts';
import { expectLengths, expectPoint, expectSame, LENGTH_TOLERANCE, openText } from './compare.ts';
import type {
  RecordedAffine,
  RecordedCrop,
  RecordedCutLine,
  RecordedGroup,
  RecordedOutlines,
  RecordedStrand,
  RecordedStrip,
  XY,
} from './recordings.ts';

interface SavedColors {
  readonly color: { readonly hex: string; readonly name?: string };
  readonly strips: readonly { readonly patternList: readonly (readonly (number | null)[] | null)[] }[];
}

/**
 * Opens a file with the strands and colors exactly as it stored them. The importer renumbers the strands in
 * saved colors for generated strands, so this reads the colors itself.
 */
export function openStored(text: string): ImportedDesign {
  const { colorMap, ...file } = JSON.parse(text) as { colorMap?: readonly SavedColors[] };
  const opened = openText(JSON.stringify(file));
  const { groups } = opened.design;
  const strandRef = (ref: readonly (number | null)[] | null): readonly StrandRef[] => {
    const [group, tile, strand] = ref ?? [];
    if (typeof group !== 'number' || typeof tile !== 'number' || typeof strand !== 'number') return [];
    const placed = groups[group]?.tiles[tile];
    return placed ? [{ tile: placed.id, strand: strandIndex(strand) }] : [];
  };
  const colors = (colorMap ?? []).map(
    ({ color, strips }, i): ColorGroup => ({
      id: colorGroupId(`color${i}`),
      color: defined(hexColor(color.hex), 'color'),
      name: color.name ?? color.hex,
      strips: strips.map(({ patternList }) => patternList.flatMap(strandRef)),
    }),
  );
  const traced = traceAll(opened.design, opened.storedStrands);
  const painted = findPaintedPieces(mergeSameColors(colors), traced);
  return { ...opened, design: { ...opened.design, colors: painted } };
}

export const traceAll = (design: Design, strands: StrandTable): readonly TracedGroup[] =>
  design.groups.map((group) => traceGroup(design, group.id, strands));

/** What the app traces with, while recordings are compared through the strands in the file. */
export const generatedStrands = (design: Design): StrandTable =>
  new Map(design.palette.map((def) => [def.id, generateStrands(def)]));

/** With what the legacy app keeps besides. */
export const traceWithDirections = (
  design: Design,
  strands: StrandTable,
): readonly (readonly TracedStrip[])[] => {
  const index = indexDesign(design);
  return design.groups.map(({ id }) =>
    traceStrips(index, strandsToTrace(index, id, strands), design.settings.extension),
  );
};

/** Strip order, path, over and under, extensions and lengths. */
export function expectRecordedStrips(
  design: Design,
  strands: StrandTable,
  recorded: readonly (readonly RecordedStrip[])[],
): void {
  const index = indexDesign(design);
  const groups = traceWithDirections(design, strands);
  const traces = traceAll(design, strands);
  expect(groups.map((strips) => strips.length)).toEqual(recorded.map((strips) => strips.length));
  recorded.forEach((strips, g) => {
    const traced = defined(groups[g], 'group');
    const sources = defined(traces[g], 'traced group').strands;
    expect(
      traced.map(({ strip }) =>
        strip.path.map(({ strand: { tile, strand }, reversed }) => ({
          tile: index.tile(tile).position,
          strand,
          source: sources.get(tile)?.[strand]?.source,
          reversed,
        })),
      ),
    ).toEqual(strips.map(({ path }) => path));
    strips.forEach((wanted, s) => {
      const where = `group ${g} strip ${s}`;
      const { strip, firstOver } = defined(traced[s], 'strip');
      expectSame(strip.index, s, `${where} number`);
      expectSame(strip.closed, wanted.closed, `${where} closed`);
      expectSame(firstOver, wanted.direction, `${where} direction`);
      // The recorded direction is that of the first point. On an open strip that is either its first crossing
      // or a plain end, and then the first crossing is on the other level.
      if (!wanted.closed && wanted.direction !== null) {
        const startsOver = wanted.extendedStart ? wanted.direction : !wanted.direction;
        expectSame(strip.startsOver, startsOver, `${where} starts over`);
      }
      expectSame(strip.extended.start, wanted.extendedStart, `${where} extended start`);
      expectSame(strip.extended.end, wanted.extendedEnd, `${where} extended end`);
      expectLengths(strip.lengths, wanted.lengths, LENGTH_TOLERANCE, where);
    });
  });
}

const pairs = (flat: readonly number[]): readonly XY[] =>
  Array.from({ length: flat.length / 2 }, (_, i) => [
    defined(flat[2 * i], 'x'),
    defined(flat[2 * i + 1], 'y'),
  ]);

/**
 * How far two outlines of a strip are apart, in px: the largest distance from a corner of one polygon to the
 * border of the one it is paired with. Order and starting corner don't matter. Infinity if one has more
 * polygons than the other.
 */
export function outlineDistance(actual: StripOutline, recorded: readonly (readonly number[])[]): number {
  if (actual.length !== recorded.length) return Number.POSITIVE_INFINITY;
  const left = recorded.map(pairs);
  let worst = 0;
  for (const polygon of actual) {
    const corners = polygon.map(({ x, y }): XY => [x, y]);
    const distances = left.map((other) => polygonDistance(corners, other));
    const nearest = Math.min(...distances);
    left.splice(distances.indexOf(nearest), 1);
    worst = Math.max(worst, nearest);
  }
  return worst;
}

function polygonDistance(a: readonly XY[], b: readonly XY[]): number {
  const boxes = boxDistance(a, b);
  // Polygons whose boxes differ by this much are not a pair, and the exact distance takes long to work out.
  if (boxes > 1) return boxes;
  const farthest = (from: readonly XY[], to: readonly XY[]) =>
    Math.max(...from.map((corner) => distanceToBorder(corner, to)));
  return Math.max(farthest(a, b), farthest(b, a));
}

function boxDistance(a: readonly XY[], b: readonly XY[]): number {
  const box = (points: readonly XY[]) =>
    [0, 1].flatMap((axis) => {
      const values = points.map((p) => p[axis] ?? 0);
      return [Math.min(...values), Math.max(...values)];
    });
  const other = box(b);
  return Math.max(...box(a).map((side, i) => Math.abs(side - defined(other[i], 'side'))));
}

const distanceToBorder = ([px, py]: XY, border: readonly XY[]): number =>
  Math.min(
    ...border.map(([ax, ay], i) => {
      const [bx, by] = defined(border[(i + 1) % border.length], 'corner');
      const [dx, dy] = [bx - ax, by - ay];
      const squared = dx * dx + dy * dy;
      const along = squared === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / squared;
      const t = Math.max(0, Math.min(1, along));
      return Math.hypot(px - ax - t * dx, py - ay - t * dy);
    }),
  );

/** The largest distance over all strips, and where it is. */
export function worstOutline(
  actual: readonly (readonly StripOutline[])[],
  recorded: RecordedOutlines,
): { readonly distance: number; readonly at: string } {
  expect(actual.map((strips) => strips.length)).toEqual(recorded.map((strips) => strips.length));
  let worst = { distance: 0, at: 'nowhere' };
  recorded.forEach((strips, g) => {
    strips.forEach((polygons, s) => {
      const outline = defined(actual[g]?.[s], 'outline');
      const distance = outlineDistance(outline, polygons);
      if (distance > worst.distance) worst = { distance, at: `group ${g} strip ${s}` };
    });
  });
  return worst;
}

export function expectCutTemplate(actual: readonly CutLine[], recorded: readonly RecordedCutLine[]): void {
  expect(actual).toHaveLength(recorded.length);
  recorded.forEach(([kind, x1, y1, x2, y2], i) => {
    const line = defined(actual[i], 'line');
    expectSame(line.kind, kind, `line ${i}`);
    expectPoint(line.from, [x1, y1], LENGTH_TOLERANCE, `line ${i} from`);
    expectPoint(line.to, [x2, y2], LENGTH_TOLERANCE, `line ${i} to`);
  });
}

/** The definitions of a file by the number the file gives them. */
export function definitionsOf(text: string, design: Design): ReadonlyMap<number, TileDefId> {
  const { palette } = JSON.parse(text) as { readonly palette: readonly { readonly polygonID: number }[] };
  return new Map(palette.map(({ polygonID }, i) => [polygonID, defined(design.palette[i], 'definition').id]));
}

/**
 * `base` with the groups of a recording in place of its own. Tiles get the given ids, or are named by their
 * place, as "group/tile".
 */
export function withGroups(
  base: Design,
  groups: readonly RecordedGroup[],
  defs: ReadonlyMap<number, TileDefId>,
  ids: readonly (readonly TileId[])[] = [],
): Design {
  const affine = <A extends Space, B extends Space>([a, b, c, d, e, f]: RecordedAffine): Affine<A, B> => ({
    a,
    b,
    c,
    d,
    e,
    f,
  });
  return {
    ...base,
    groups: groups.map(({ transform, tiles, joins }, g): MeasuredGroup => {
      const placed = tiles.map((tile, t) => ({
        id: ids[g]?.[t] ?? tileId(`${g}/${t}`),
        def: defined(defs.get(tile.polygonID), 'definition'),
        toGroup: affine<'tile', 'group'>(tile.transform),
      }));
      const edge = ([t, e]: XY) => {
        const { id, def } = defined(placed[t], 'tile');
        const shape = defined(
          base.palette.find((other) => other.id === def),
          'definition',
        ).shape;
        return { tile: id, edge: edgeIndex(e, shapeEdges(shape).length) };
      };
      const joinsThatAre = (planar: boolean) =>
        joins.filter((join) => join.planar === planar).map(({ a, b }) => ({ a: edge(a), b: edge(b) }));
      return {
        kind: 'measured',
        id: groupId(`group${g}`),
        toCanvas: affine<'group', 'canvas'>(transform),
        tiles: placed,
        planarJoins: joinsThatAre(true),
        nonPlanarJoins: joinsThatAre(false),
      };
    }),
  };
}

type RecordedCropPoint = Pick<RecordedCrop['points'][number], 'kind' | 'group' | 'tile' | 'index'>;

export function withCrop(design: Design, enabled: boolean, points: readonly RecordedCropPoint[]): Design {
  const cropPoint = ({ kind, group, tile, index = 0 }: RecordedCropPoint): CropPoint => {
    const groupAt = defined(design.groups[group], 'group');
    const placed = defined(indexDesign(design).tiles(groupAt.id)[tile], 'tile');
    if (kind === 'center') return { kind, tile: placed.id };
    if (kind === 'vertex') return { kind, tile: placed.id, vertex: index };
    const sides = shapeEdges(placed.def.shape).length;
    return { kind, edge: { tile: placed.id, edge: edgeIndex(index, sides) } };
  };
  return { ...design, crop: { enabled, points: points.map(cropPoint) } };
}

/** Strands as a recording has them, for a tile that has its own. */
export const specsFrom = (
  strands: readonly Pick<RecordedStrand, 'start' | 'end' | 'corners'>[],
  sides: number,
): readonly StrandSpec[] =>
  strands.map(({ start, end, corners }) => ({
    start: { edge: edgeIndex(start.edge, sides), proportion: start.proportion },
    end: { edge: edgeIndex(end.edge, sides), proportion: end.proportion },
    path: { kind: 'absolute', points: corners.map(([x, y]) => ({ x, y })) },
  }));
