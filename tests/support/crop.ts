import { defined, edgeIndex } from '../../src/core/brand.ts';
import { cropOf, cropStrands } from '../../src/core/crop/crop.ts';
import type { Polygon } from '../../src/core/geometry/polygon.ts';
import { polygonEdges } from '../../src/core/geometry/polygon.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import { type Affine, apply, type Point, type Space } from '../../src/core/geometry/space.ts';
import {
  alongEdge,
  cross,
  direction,
  distance,
  dot,
  type Line,
  norm,
  subtract,
} from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { type DesignIndex, indexDesign, type PlacedTile } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { mergeNearParallel } from '../../src/core/pattern/merge.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import type { Strand } from '../../src/core/pattern/strand.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { expectNear, expectSame, expectStrand } from './compare.ts';
import { regionOf, type SpotRef } from './crops.ts';
import type {
  RecordedCrop,
  RecordedEnd,
  RecordedStrand,
  RecordedStrip,
  RecordedTrace,
  XY,
} from './recordings.ts';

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

/**
 * Every tile's strands in the recorded order and direction. Returns how many there were, and the pieces that
 * the legacy app lost, as "tile/strand" with their numbers before cropping. The others have to be as recorded
 * if these are taken away. `recordedHull` is what the legacy app cropped to.
 */
export function expectCut(
  design: Design,
  stored: StrandTable,
  wanted: NonNullable<RecordedTrace['cut']>,
  recordedHull: RecordedCrop['hull'],
): { readonly count: number; readonly found: readonly string[] } {
  const index = indexDesign(design);
  const region = defined(regionOf(design) ?? undefined, 'crop');
  let count = 0;
  const found: string[] = [];
  expectSame(design.groups.length, wanted.length, 'group count');
  design.groups.forEach((group, g) => {
    const tiles = index.tiles(group.id);
    const wantedTiles = defined(wanted[g], 'recorded group');
    expectSame(tiles.length, wantedTiles.length, `group ${g} tile count`);
    tiles.forEach((placed, t) => {
      const where = `group ${g} tile ${t}`;
      const before = uncroppedStrands(placed, stored);
      const crop = defined(cropOf(group) ?? undefined, 'crop');
      const all = cropStrands(before, placed.def.shape, placed.toGroup, crop);
      const wantedStrands = defined(wantedTiles[t], 'recorded tile');
      const lost = all.filter((strand) => !wantedStrands.some((other) => isSamePiece(strand, other)));
      found.push(...lost.map(({ source }) => `${t}/${source}`));
      const cut = without(all, lost);
      const edgeCount = shapeEdges(placed.def.shape).length;
      const onWholeSide = (end: RecordedEnd): RecordedEnd =>
        end.edge < edgeCount
          ? end
          : { ...end, proportion: 1 - legacyProportion(end, index.toCanvas(placed), region, recordedHull) };
      expectSame(cut.length, wantedStrands.length, `${where} strand count`);
      cut.forEach((strand, s) => {
        const asRecorded = defined(wantedStrands[s], 'recorded strand');
        const recorded = {
          ...asRecorded,
          start: onWholeSide(asRecorded.start),
          end: onWholeSide(asRecorded.end),
        };
        expectSame(strand.source, recorded.source, `${where} strand ${s} source`);
        // The legacy app forgets the template of a strand when it crops the tile. Nothing used it after that.
        const template = before[strand.source]?.template;
        expectSame(strand.template, template, `${where} strand ${s} template`);
        expectStrand(strand, { ...recorded, template: template ?? null }, edgeCount, `${where} strand ${s}`);
        count++;
      });
    });
  });
  return { count, found };
}

const isSamePiece = (piece: Strand, { source, start, end }: RecordedStrand & { readonly source: number }) =>
  piece.source === source &&
  [[piece.start, start] as const, [piece.end, end] as const].every(
    ([a, b]) => Math.hypot(a.point.x - b.point[0], a.point.y - b.point[1]) < 1e-3,
  );

interface FoundStrip {
  /** Its number, which moves the later ones on. */
  readonly at: number;
  readonly strip: RecordedStrip;
  /** Nothing holds it, so it is no strip, but it is still among the strands of its tile. */
  readonly isLoose?: boolean;
  /** What the piece changes in the recorded strips that it crosses, by their recorded number. */
  readonly others?: Readonly<Record<number, Partial<RecordedStrip>>>;
}

/** Sessions of crop-clicks in which the legacy app lost a piece that is a strip of its own. */
const FOUND_STRIPS: Readonly<Record<string, FoundStrip>> = {
  'Here a strand still counts as crossing at a tile edge although every other strand there is cropped away. Drawing the outlines fails and strip view does not open.':
    {
      at: 5,
      strip: {
        path: [{ tile: 2, strand: 0, source: 1, reversed: false }],
        closed: false,
        direction: true,
        extendedStart: false,
        extendedEnd: true,
        lengths: [[8.20426, 30.618615, 15]],
      },
      others: {
        3: {
          lengths: [
            [8.204231, 30.618615, 30.618614, 8.20424],
            [8.204249, 30.618605, 15],
          ],
        },
        // Nothing decided their level before. Now they alternate with the strip across the edge.
        6: { direction: false },
        7: { direction: true },
      },
    },
  'Saved after choosing points.': {
    at: 9,
    strip: {
      path: [{ tile: 5, strand: 4, source: 5, reversed: false }],
      closed: false,
      direction: true,
      extendedStart: true,
      extendedEnd: false,
      lengths: [[15, 26.583722]],
    },
  },
  'Here the vertices of neighbouring tiles have exactly the same position. After opening the file, all of them are selected and not just the one that was clicked.':
    {
      at: 5,
      isLoose: true,
      strip: {
        path: [{ tile: 9, strand: 1, source: 1, reversed: false }],
        closed: false,
        direction: true,
        extendedStart: false,
        extendedEnd: false,
        lengths: [[7.925635]],
      },
    },
};

/** The recorded strips of a session of crop-clicks, with the strip that the legacy app lost if it is one. */
export function withFoundStrip(
  about: string,
  groups: readonly (readonly RecordedStrip[])[],
): readonly (readonly RecordedStrip[])[] {
  const found = FOUND_STRIPS[about];
  const place = found?.strip.path[0];
  if (!found || !place) return groups;
  return groups.map((strips) =>
    strips
      .map((strip, s) => ({
        ...strip,
        // Later strands of the tile have moved up by one.
        path: strip.path.map((step) =>
          step.tile === place.tile && step.strand >= place.strand
            ? { ...step, strand: step.strand + 1 }
            : step,
        ),
        ...found.others?.[s],
      }))
      .toSpliced(found.at, 0, ...(found.isLoose ? [] : [found.strip])),
  );
}

/**
 * px. What a crop line leaves behind the last slit of some strips in these sessions. That is less than the 4 px that hold it,
 * so they stick out past the line now, as they do where it runs through a crossing.
 */
const NOW_EXTENDED: Readonly<Record<string, readonly number[]>> = {
  'Points one at a time. Fewer than three crop nothing.': [2.926031, 1.431274, 0.969286],
  'Saved after choosing points.': [2.926031],
  'Points in both groups, then only in the first.': [3.098921],
};

/** The recorded strips of a session, with the extensions that some of them have now. */
export function withNewExtensions(
  about: string,
  groups: readonly (readonly RecordedStrip[])[],
): readonly (readonly RecordedStrip[])[] {
  const isShort = (segment: readonly number[] | undefined, at: 0 | -1) =>
    segment !== undefined && segment.length > 1 && (NOW_EXTENDED[about] ?? []).includes(segment.at(at) ?? 0);
  return groups.map((strips) =>
    strips.map((strip) => {
      const [first, last] = [isShort(strip.lengths[0], 0), isShort(strip.lengths.at(-1), -1)];
      if (!first && !last) return strip;
      const lengths = strip.lengths.map((segment) => [...segment]);
      const [start, end] = [defined(lengths[0], 'segment'), defined(lengths.at(-1), 'segment')];
      if (first) start[0] = defined(start[0], 'length') + 15;
      if (last) end[end.length - 1] = defined(end.at(-1), 'length') + 15;
      return {
        ...strip,
        extendedStart: strip.extendedStart || first,
        extendedEnd: strip.extendedEnd || last,
        lengths,
      };
    }),
  );
}

/** The other strands of a tile, as if nothing crossed them there. */
function without(strands: readonly Strand[], taken: readonly Strand[]): readonly Strand[] {
  const left = strands.filter((strand) => !taken.includes(strand));
  return left.map((strand) => ({
    ...strand,
    crossings: strand.crossings.flatMap((crossing) => {
      const other = left.indexOf(defined(strands[crossing.other], 'crossed strand'));
      return other < 0 ? [] : [{ ...crossing, other }];
    }),
  }));
}

/**
 * How far along a side of the region an end is. The legacy app counts from the first end of the side, which is
 * the other way round than on the edges of a tile. A side of the recorded hull can end in a corner of almost
 * 180 degrees that is now left out. Then this is measured along the longer side that it is part of.
 */
function legacyProportion(
  end: RecordedEnd,
  toCanvas: Affine<'tile', 'canvas'>,
  region: Polygon<'canvas'>,
  recordedHull: RecordedCrop['hull'],
): number {
  const at = apply(toCanvas, { x: end.point[0], y: end.point[1] });
  const share = ([from, to]: Line<'canvas'>) =>
    dot(subtract(at, from), subtract(to, from)) / distance(from, to) ** 2;
  const isOn = (p: Point<'canvas'>) => (side: Line<'canvas'>) => distanceToSegment(p, side) < 1e-3;
  const recordedCorners = recordedHull.map(([x, y]): Point<'canvas'> => ({ x, y }));
  const recordedSide = polygonEdges(recordedCorners).find(
    (side) => isOn(at)(side) && Math.abs(share(side) - end.proportion) < 1e-5,
  );
  const [from, to] = defined(recordedSide, 'recorded side');
  const isCorner = (p: Point<'canvas'>) => region.some((corner) => distance(corner, p) < 1e-3);
  if (isCorner(from) && isCorner(to)) return end.proportion;
  const side = polygonEdges(region).find((side) => isOn(from)(side) && isOn(to)(side));
  return share(defined(side, 'side'));
}

/**
 * The hull has the recorded corners, except for some that lie on a side of it. Returns how many of those there
 * are.
 */
export function expectHull(
  region: Polygon<'canvas'> | null,
  wanted: RecordedCrop['hull'],
  where: string,
): number {
  const hull = region ?? [];
  // Recordings are rounded to 6 decimals.
  const isAt = ({ x, y }: Point<'canvas'>, [wantedX, wantedY]: XY) =>
    Math.abs(x - wantedX) <= 1e-6 && Math.abs(y - wantedY) <= 1e-6;
  const corners = wanted.filter((point) => hull.some((corner) => isAt(corner, point)));
  expectSame(hull.length, corners.length, `${where} hull corners`);
  // Either of two corners that are as far to the left can come first.
  const first = Math.max(
    0,
    hull.findIndex((corner) => corners[0] && isAt(corner, corners[0])),
  );
  corners.forEach((wantedCorner, i) => {
    const corner = defined(hull[(first + i) % hull.length], 'corner');
    expectSame(isAt(corner, wantedCorner), true, `${where} hull corner ${i} in its place`);
  });
  const leftOut = wanted.filter((point) => !corners.includes(point));
  for (const [x, y] of leftOut) {
    const away = Math.min(...polygonEdges(hull).map((side) => distanceToSegment({ x, y }, side)));
    expectNear(away, 0, 1e-5, `${where} distance of ${x}, ${y} to the hull`);
  }
  return leftOut.length;
}

type RecordedCropPoint = Pick<RecordedCrop['points'][number], 'kind' | 'group' | 'tile' | 'index'>;

export function toSpot(index: DesignIndex, point: RecordedCropPoint): SpotRef {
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

/** px inside the line through a side of a hull, negative outside. */
export function depthBehind<S extends Space>(side: Line<S>, p: Point<S>): number {
  const along = direction(side);
  return -cross(along, subtract(p, side[0])) / norm(along);
}

/** px inside the nearest side, negative outside. */
export const depthInside = <S extends Space>(hull: Polygon<S>, p: Point<S>): number =>
  Math.min(...polygonEdges(hull).map((side) => depthBehind(side, p)));

/** The part of a segment inside a hull, or null. With a margin, the hull is that many px larger on every side. */
export function chord<S extends Space>(hull: Polygon<S>, segment: Line<S>, margin = 0): Line<S> | null {
  let first = 0;
  let last = 1;
  for (const side of polygonEdges(hull)) {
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
