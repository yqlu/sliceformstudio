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
  tileDefId,
  tileId,
} from '../../src/core/brand.ts';
import { signedArea } from '../../src/core/geometry/polygon.ts';
import type { Affine, Space } from '../../src/core/geometry/space.ts';
import { mergeSameColors } from '../../src/core/model/colors.ts';
import type { ColorGroup, Design, Join, MeasuredGroup, StrandRef } from '../../src/core/model/design.ts';
import { allTiles, indexDesign } from '../../src/core/model/designIndex.ts';
import { changeTiles } from '../../src/core/model/group.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { isDrawn, type StrandSpec, type TileDef } from '../../src/core/model/tile.ts';
import type { Strand } from '../../src/core/pattern/strand.ts';
import type { StrandTable } from '../../src/core/pattern/strandsIn.ts';
import type { MeasuredImport } from '../../src/core/slfm/importSlfm.ts';
import { findPaintedPieces } from '../../src/core/slfm/paintedPieces.ts';
import { importStrands } from '../../src/core/slfm/strands.ts';
import type { CutLine, Strip, StripOutline, TracedGroup } from '../../src/core/trace/strip.ts';
import { tilesOn } from '../../src/core/trace/surfaceTiles.ts';
import { traceGroup } from '../../src/core/trace/traceGroup.ts';
import { surfacesInOrder } from './commands.ts';
import { expectLengths, expectPoint, expectSame, LENGTH_TOLERANCE, openText } from './compare.ts';
import { cropped, type SpotRef } from './crops.ts';
import { generateStrands } from './drawn.ts';
import type {
  RecordedAffine,
  RecordedCrop,
  RecordedCutLine,
  RecordedGroup,
  RecordedStrand,
  RecordedStrip,
  XY,
} from './recordings.ts';

interface SavedColors {
  readonly color: { readonly hex: string };
  readonly strips: readonly { readonly patternList: readonly (readonly (number | null)[] | null)[] }[];
}

interface SavedFile {
  readonly colorMap?: readonly SavedColors[];
  readonly polylist: readonly {
    readonly tiles: readonly { readonly patterns?: Parameters<typeof importStrands>[0] }[];
  }[];
}

/**
 * Opens a file with the strands and colors exactly as it stored them. The importer renumbers the strands in
 * saved colors for generated strands, so this reads the colors itself.
 */
export function openStored(text: string): MeasuredImport {
  const { colorMap, ...file } = JSON.parse(text) as SavedFile;
  const read = openText(JSON.stringify(file));
  const placed = new Map(
    allTiles(indexDesign(read.design)).map(({ id }, i) => [
      id,
      file.polylist.flatMap(({ tiles }) => tiles)[i]?.patterns ?? [],
    ]),
  );
  const opened = withPlacedStrands(read, (tile, { shape }) =>
    importStrands(defined(placed.get(tile), 'tile in the file'), shape),
  );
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
      strips: strips.map(({ patternList }) => patternList.flatMap(strandRef)),
    }),
  );
  const traced = traceAll(opened.design, opened.storedStrands, true);
  const painted = findPaintedPieces(mergeSameColors(colors), traced);
  return { ...opened, design: { ...opened.design, colors: painted } };
}

/**
 * As the legacy app shows a design: each inferred tile has the strands that somebody clicked on Infer for, and is a definition
 * of its own.
 */
export function withPlacedStrands(
  { design, storedStrands }: MeasuredImport,
  strandsFor: (tile: TileId, def: TileDef) => readonly Strand[],
): MeasuredImport {
  const table = new Map(storedStrands);
  const own = new Map<TileId, TileDef>();
  for (const { id, def } of allTiles(indexDesign(design))) {
    if (isDrawn(def)) continue;
    const placed: TileDef = { ...def, id: tileDefId(`inferred ${id}`), motif: { kind: 'none' } };
    table.set(placed.id, strandsFor(id, def));
    own.set(id, placed);
  }
  return {
    storedStrands: table,
    design: {
      ...design,
      palette: [...design.palette, ...own.values()],
      groups: design.groups.map((group) =>
        changeTiles(group, (tiles) =>
          tiles.map((tile) => ({ ...tile, def: own.get(tile.id)?.id ?? tile.def })),
        ),
      ),
    },
  };
}

/**
 * Files of version 0.3 that have inferred tiles, but not what somebody got for them. The legacy app opens them empty. Now they
 * are filled, so there are other strips.
 */
export const NOW_FILLED: readonly string[] = ['old/bourgoin31_infer'];

/** In the order in which the legacy app has them. */
export const traceAll = (design: Design, stored: StrandTable, withScraps = false): readonly TracedGroup[] =>
  surfacesInOrder(design).map(({ groups: [first] }) => traceGroup(design, first, { stored, withScraps }));

/** What the app traces with, while recordings are compared through the strands in the file. */
export const generatedStrands = (design: Design): StrandTable =>
  new Map(design.palette.filter(isDrawn).map((def) => [def.id, generateStrands(def)]));

/**
 * What the legacy app calls the direction of a strip: whether it goes over at the first point of its first
 * section. On an open strip that is its start, which can be a plain end, and then the first crossing is on the
 * other level. On a closed one it is the crossing where the second strand of the path starts, or else the last
 * one before that.
 */
function directionOf({ path, closed, startsOver }: Strip, strands: TracedGroup['strands']): boolean {
  const steps = path.map(({ strand: { tile, strand: number }, reversed }) => {
    const strand = defined(strands.get(tile)?.[number], 'strand');
    const [entry, exit] = reversed ? [strand.end, strand.start] : [strand.start, strand.end];
    return { tile, crossings: strand.crossings.length, entry, exit };
  });
  const [first, last] = [defined(steps[0], 'first strand'), defined(steps.at(-1), 'last strand')];
  if (!closed) return first.entry.crosses === startsOver;
  const second = steps[1] ?? first;
  const crosses = (from: typeof first, to: typeof first) =>
    from.exit.crosses && !(from.tile === to.tile && from.exit.edge === to.entry.edge);
  // Crossings after the first one of the path.
  const after = first.crossings + Number(crosses(last, first)) - Number(!crosses(first, second));
  return startsOver === (after % 2 === 0);
}

/** Each strand is in one strip. Only what a crop cuts out of a strip and no slit holds is in none. */
export function expectEveryStrandOnce({ strips, strands }: TracedGroup, isCropped: boolean): void {
  const used = strips.flatMap(({ path }) => path.map(({ strand }) => `${strand.tile}/${strand.strand}`));
  expect(new Set(used).size).toBe(used.length);
  const wanted = [...strands].flatMap(([tile, own]) =>
    own.flatMap(({ crossings }, i) => (isCropped && crossings.length === 0 ? [] : [`${tile}/${i}`])),
  );
  if (isCropped) expect(used).toEqual(expect.arrayContaining(wanted));
  else expect(used.sort()).toEqual(wanted.sort());
}

/** Strip order, path, over and under, extensions and lengths. */
export function expectRecordedStrips(
  design: Design,
  strands: StrandTable,
  recorded: readonly (readonly RecordedStrip[])[],
): void {
  const index = indexDesign(design);
  const groups = traceAll(design, strands);
  const places = groups.map(({ group }) => tilesOn(index, index.surface(group)).map(({ id }) => id));
  expect(groups.map((group) => group.strips.length)).toEqual(recorded.map((strips) => strips.length));
  recorded.forEach((strips, g) => {
    const traced = defined(groups[g], 'group');
    expect(
      traced.strips.map(({ path }) =>
        path.map(({ strand: { tile, strand }, reversed }) => ({
          tile: places[g]?.indexOf(tile),
          strand,
          source: traced.strands.get(tile)?.[strand]?.source,
          reversed,
        })),
      ),
    ).toEqual(strips.map(({ path }) => path));
    strips.forEach((wanted, s) => {
      const where = `group ${g} strip ${s}`;
      const strip = defined(traced.strips[s], 'strip');
      expectSame(strip.index, s, `${where} number`);
      expectSame(strip.closed, wanted.closed, `${where} closed`);
      // Without a direction, the legacy app draws a strip as if it went under.
      expectSame(directionOf(strip, traced.strands), wanted.direction ?? false, `${where} direction`);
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
 * border of the one it is paired with. Order and starting corner don't matter, nor do slivers without an area, which
 * rounding leaves in some recordings. Infinity if one has more polygons than the other.
 */
export function outlineDistance(actual: StripOutline, recorded: readonly (readonly number[])[]): number {
  const left = recorded
    .map(pairs)
    .filter((polygon) => Math.abs(signedArea(polygon.map(([x, y]) => ({ x, y })))) > 0.01);
  if (actual.length !== left.length) return Number.POSITIVE_INFINITY;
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
  const links: Join[] = [];
  return {
    ...base,
    links,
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
      links.push(...joinsThatAre(false));
      return {
        kind: 'measured',
        id: groupId(`group${g}`),
        toCanvas: affine<'group', 'canvas'>(transform),
        crop: null,
        tiles: placed,
        joins: joinsThatAre(true),
      };
    }),
  };
}

type RecordedCropPoint = Pick<RecordedCrop['points'][number], 'kind' | 'group' | 'tile' | 'index'>;

export function withCrop(design: Design, enabled: boolean, points: readonly RecordedCropPoint[]): Design {
  const spot = ({ kind, group, tile, index = 0 }: RecordedCropPoint): SpotRef => {
    const groupAt = defined(design.groups[group], 'group');
    const placed = defined(indexDesign(design).tiles(groupAt.id)[tile], 'tile');
    if (kind === 'center') return { kind, tile: placed.id };
    if (kind === 'vertex') return { kind, tile: placed.id, vertex: index };
    const sides = shapeEdges(placed.def.shape).length;
    return { kind, edge: { tile: placed.id, edge: edgeIndex(index, sides) } };
  };
  return cropped(design, points.map(spot), enabled);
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
