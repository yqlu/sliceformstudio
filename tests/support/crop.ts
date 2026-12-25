import { defined, edgeIndex } from '../../src/core/brand.ts';
import type { CropRegion } from '../../src/core/crop/crop.ts';
import { cropStrands } from '../../src/core/crop/crop.ts';
import type { Polygon } from '../../src/core/geometry/polygon.ts';
import { polygonEdges } from '../../src/core/geometry/polygon.ts';
import type { Point, Space } from '../../src/core/geometry/space.ts';
import {
  alongEdge,
  cross,
  direction,
  distance,
  type Line,
  norm,
  subtract,
} from '../../src/core/geometry/vector.ts';
import type { CropPoint, Design } from '../../src/core/model/design.ts';
import { type DesignIndex, indexDesign, type PlacedTile } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { mergeNearParallel } from '../../src/core/pattern/merge.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import type { Strand } from '../../src/core/pattern/strand.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { expectNear, expectSame, expectStrand } from './compare.ts';
import type { RecordedCrop, RecordedTrace } from './recordings.ts';

/** The strands of a placed tile as they are just before cropping. */
export function uncroppedStrands(
  { def, tile }: PlacedTile,
  stored: StrandTable,
  merge: typeof mergeNearParallel = mergeNearParallel,
): readonly Strand[] {
  const strands = tile.ownStrands
    ? placeStrands(def.shape, tile.ownStrands)
    : defined(stored.get(def.id), 'stored strands');
  return def.motif.kind === 'infer' ? strands : merge(strands, def.shape);
}

export const placedTiles = (index: DesignIndex): readonly PlacedTile[] =>
  index.design.groups.flatMap((group) => index.tiles(group.id));

/** Every tile's strands in the recorded order and direction. Returns how many there were. */
export function expectCut(
  design: Design,
  stored: StrandTable,
  region: CropRegion,
  wanted: NonNullable<RecordedTrace['cut']>,
): number {
  const index = indexDesign(design);
  let count = 0;
  expectSame(design.groups.length, wanted.length, 'group count');
  design.groups.forEach((group, g) => {
    const tiles = index.tiles(group.id);
    const wantedTiles = defined(wanted[g], 'recorded group');
    expectSame(tiles.length, wantedTiles.length, `group ${g} tile count`);
    tiles.forEach((placed, t) => {
      const where = `group ${g} tile ${t}`;
      const before = uncroppedStrands(placed, stored);
      const cut = cropStrands(before, placed.def.shape, index.toCanvas(placed), region);
      const wantedStrands = defined(wantedTiles[t], 'recorded tile');
      const edgeCount = shapeEdges(placed.def.shape).length;
      expectSame(cut.length, wantedStrands.length, `${where} strand count`);
      cut.forEach((strand, s) => {
        const recorded = defined(wantedStrands[s], 'recorded strand');
        expectSame(strand.source, recorded.source, `${where} strand ${s} source`);
        // The legacy app forgets the template of a strand when it crops the tile. Nothing used it after that.
        const template = before[strand.source]?.template;
        expectSame(strand.template, template, `${where} strand ${s} template`);
        expectStrand(strand, { ...recorded, template: template ?? null }, edgeCount, `${where} strand ${s}`);
        count++;
      });
    });
  });
  return count;
}

export function expectHull(region: CropRegion | null, wanted: RecordedCrop['hull'], where: string): void {
  const hull = region?.hull ?? [];
  expectSame(hull.length, wanted.length, `${where} hull corners`);
  wanted.forEach(([x, y], i) => {
    const corner = defined(hull[i], 'corner');
    // Recordings are rounded to 6 decimals.
    expectNear(corner.x, x, 1e-6, `${where} hull corner ${i} x`);
    expectNear(corner.y, y, 1e-6, `${where} hull corner ${i} y`);
  });
}

type RecordedCropPoint = Pick<RecordedCrop['points'][number], 'kind' | 'group' | 'tile' | 'index'>;

export function toCropPoint(index: DesignIndex, point: RecordedCropPoint): CropPoint {
  const group = defined(index.design.groups[point.group], 'group');
  const { id: tile, def } = defined(index.tiles(group.id)[point.tile], 'tile');
  switch (point.kind) {
    case 'center':
      return { kind: 'center', tile };
    case 'vertex':
      return { kind: 'vertex', tile, vertex: defined(point.index, 'vertex index') };
    case 'edgeMidpoint': {
      const edge = edgeIndex(defined(point.index, 'edge index'), shapeEdges(def.shape).length);
      return { kind: 'edgeMidpoint', edge: { tile, edge } };
    }
  }
}

/** The sides of a hull, without those between two corners that are in the same place up to rounding. */
export const solidSides = <S extends Space>(hull: Polygon<S>): readonly Line<S>[] =>
  polygonEdges(hull).filter(([a, b]) => distance(a, b) > 1e-3);

/** px inside the line through a side of a hull, negative outside. */
export function depthBehind<S extends Space>(side: Line<S>, p: Point<S>): number {
  const along = direction(side);
  return -cross(along, subtract(p, side[0])) / norm(along);
}

/** px inside the nearest side, negative outside. */
export const depthInside = <S extends Space>(hull: Polygon<S>, p: Point<S>): number =>
  Math.min(...solidSides(hull).map((side) => depthBehind(side, p)));

/** The part of a segment inside a hull, or null. With a margin, the hull is that many px larger on every side. */
export function chord<S extends Space>(hull: Polygon<S>, segment: Line<S>, margin = 0): Line<S> | null {
  let first = 0;
  let last = 1;
  for (const side of solidSides(hull)) {
    const from = depthBehind(side, segment[0]) + margin;
    const to = depthBehind(side, segment[1]) + margin;
    if (from < 0 && to < 0) return null;
    if (from < 0) first = Math.max(first, from / (from - to));
    if (to < 0) last = Math.min(last, from / (from - to));
  }
  return first < last ? [alongEdge(segment, 1 - first), alongEdge(segment, 1 - last)] : null;
}

export const pathLength = <S extends Space>(vertices: readonly Point<S>[]): number =>
  vertices.slice(1).reduce((sum, vertex, i) => sum + distance(defined(vertices[i], 'vertex'), vertex), 0);
