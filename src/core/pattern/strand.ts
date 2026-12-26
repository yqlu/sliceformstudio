import {
  defined,
  type EdgeIndex,
  edgeIndex,
  type Radians,
  radians,
  type StrandIndex,
  strandIndex,
} from '../brand.ts';
import { near, round6, sortedBy } from '../geometry/numeric.ts';
import { intersect, type Meeting } from '../geometry/segment.ts';
import type { Point, Space } from '../geometry/space.ts';
import {
  angleBetween,
  direction,
  distance,
  type Line,
  norm,
  samePlace,
  subtract,
} from '../geometry/vector.ts';
import type { StrandPart } from '../model/design.ts';
import { APART, SAME } from '../tolerances.ts';

export interface StrandEnd {
  /** null: ends on a crop line. */
  readonly edge: EdgeIndex | null;
  /** 1 is the first end of the edge or crop line, 0 the second. */
  readonly proportion: number;
  /**
   * Between the strand and the edge or crop line. NaN if the strand has no length there. Across a joined edge, a strip goes
   * on in the strand with the same angle.
   */
  readonly angle: Radians;
  /** Only if the strand bends right at the edge, so that its last piece has another angle. */
  readonly bend?: Bend;
  readonly point: Point<'tile'>;
  /**
   * Another strand end of this tile is at the same place, which can be the other end of this strand. On a tile
   * edge, this is judged before cropping.
   */
  readonly crosses: boolean;
}

export interface Bend {
  /** Which way the strand goes on, seen from its end into the tile. Of any length. */
  readonly heading: Point<'tile'>;
  /** Between the last piece of the strand and the edge. */
  readonly pieceAngle: Radians;
}

export interface Crossing {
  readonly point: Point<'tile'>;
  /** The straight piece it is on, counted from the start. */
  readonly segment: number;
  /** Position along that piece, 0 to 1. */
  readonly t: number;
  /** The strand it crosses, which can be this one. Position in the same list as this strand. */
  readonly other: number;
}

/** One polyline crossing a tile from edge to edge. */
export interface Strand {
  readonly start: StrandEnd;
  readonly end: StrandEnd;
  /** Including both ends. */
  readonly vertices: readonly Point<'tile'>[];
  /**
   * In order from start to end. Those of a motif leave out crossings within 1% of a corner or an end. For slits, take the
   * strands of a `TracedGroup`, which have all of them.
   */
  readonly crossings: readonly Crossing[];
  /** Position in the uncropped list. Two pieces of a cropped strand share it. */
  readonly source: StrandIndex;
  /** What cropping left of the strand. Left out if that is all of it. */
  readonly part?: StrandPart;
  readonly template?: number;
}

/** A strand whose shape is known but whose angles and crossings are not. */
export interface StrandPath {
  readonly start: PathEnd;
  readonly end: PathEnd;
  readonly corners: readonly Point<'tile'>[];
  readonly source: StrandIndex;
  readonly template?: number;
}
export interface PathEnd {
  /** Index into the list of lines given to finishStrands. */
  readonly line: number;
  readonly proportion: number;
  readonly point: Point<'tile'>;
  /** Only if the strand bends right here, as in Bend. */
  readonly heading?: Point<'tile'>;
}

/** The end of a strand that isn't cropped yet, to be given to finishStrands again. */
export const pathEnd = ({ edge, proportion, point, bend }: StrandEnd): PathEnd => ({
  line: defined(edge, 'edge of an uncropped strand'),
  proportion,
  point,
  ...(bend ? { heading: bend.heading } : {}),
});

type Angles = Pick<StrandEnd, 'angle' | 'bend'>;

/** One strand end as seen from the line it sits on. */
export interface EdgeEnd {
  readonly strand: number;
  readonly atStart: boolean;
  readonly proportion: number;
  readonly angle: number;
}

/**
 * Works out angles and crossings.
 *
 * `lines` holds the tile's edges, followed by any crop lines. `edgeCount` says where the crop lines start.
 * `before` is given after cropping: for each tile edge, the ends that were on it before, with strands numbered
 * as in `source`. They decide whether an end crosses, because its neighbour may have been cropped away.
 */
export function finishStrands(
  paths: readonly StrandPath[],
  lines: readonly Line<'tile'>[],
  edgeCount: number = lines.length,
  before?: readonly (readonly EdgeEnd[])[],
): readonly Strand[] {
  const vertices = paths.map((path) => [path.start.point, ...path.corners, path.end.point]);
  const angles = paths.map((path, i) => {
    const own = defined(vertices[i], 'strand vertices');
    const anglesAt = (end: PathEnd, neighbour: Point<'tile'> | undefined): Angles => {
      const line = defined(lines[end.line], 'line');
      const angleOf = (heading: Point<'tile'>) => radians(round6(angleBetween(heading, direction(line))));
      const pieceAngle = angleOf(subtract(defined(neighbour, 'neighbouring vertex'), end.point));
      const { heading } = end;
      return heading ? { angle: angleOf(heading), bend: { heading, pieceAngle } } : { angle: pieceAngle };
    };
    return { start: anglesAt(path.start, own[1]), end: anglesAt(path.end, own[own.length - 2]) };
  });

  const crossesStart = paths.map(() => false);
  const crossesEnd = paths.map(() => false);
  const onLine = endsByLine(
    paths.map(({ start, end }, i) => {
      const own = defined(angles[i], 'angles');
      return [
        { line: start.line, proportion: start.proportion, angle: own.start.angle },
        { line: end.line, proportion: end.proportion, angle: own.end.angle },
      ];
    }),
    lines.length,
  );
  onLine.forEach((ends, line) => {
    const uncropped = before?.[line];
    // Crop lines can be as long as the design, so a fraction of one could be any distance.
    const within =
      line < edgeCount ? SAME.proportion : SAME.end / norm(direction(defined(lines[line], 'line')));
    ends.forEach((end, i) => {
      // Matched by strand and not by angle, which changes if the strand is cut close to its first corner.
      const source = paths[end.strand]?.source;
      const crosses = uncropped
        ? uncropped.some(
            (o, j) => o.strand === source && o.atStart === end.atStart && crossesAt(uncropped, j, within),
          )
        : crossesAt(ends, i, within);
      (end.atStart ? crossesStart : crossesEnd)[end.strand] = crosses;
    });
  });

  const crossings = findCrossings(vertices);
  const finish = (end: PathEnd, own: Angles, crosses: boolean): StrandEnd => ({
    edge: end.line < edgeCount ? edgeIndex(end.line, edgeCount) : null,
    proportion: end.proportion,
    ...own,
    point: end.point,
    crosses,
  });
  return paths.map((path, i) => ({
    start: finish(path.start, defined(angles[i], 'angles').start, defined(crossesStart[i], 'start')),
    end: finish(path.end, defined(angles[i], 'angles').end, defined(crossesEnd[i], 'end')),
    vertices: defined(vertices[i], 'strand vertices'),
    crossings: defined(crossings[i], 'crossings'),
    source: path.source,
    ...(path.template === undefined ? {} : { template: path.template }),
  }));
}

/** For each tile edge, the strand ends on it, by proportion and then angle. Tracing depends on this order. */
export const edgeEnds = (strands: readonly Strand[], edgeCount: number): readonly (readonly EdgeEnd[])[] =>
  endsByLine(
    strands.map(({ start, end }) => [
      { line: start.edge, proportion: start.proportion, angle: start.angle },
      { line: end.edge, proportion: end.proportion, angle: end.angle },
    ]),
    edgeCount,
  );

interface EndOnLine extends Pick<EdgeEnd, 'proportion' | 'angle'> {
  /** null: not on one of the lines asked for. */
  readonly line: number | null;
}

/** `strands` has the start and the end of each strand. Both can be on the same line. */
function endsByLine(
  strands: readonly (readonly [EndOnLine, EndOnLine])[],
  lineCount: number,
): readonly (readonly EdgeEnd[])[] {
  const byLine: EdgeEnd[][] = Array.from({ length: lineCount }, () => []);
  strands.forEach((ends, strand) => {
    ends.forEach(({ line, proportion, angle }, i) => {
      if (line !== null) byLine[line]?.push({ strand, atStart: i === 0, proportion, angle });
    });
  });
  return byLine.map((ends) =>
    sortedBy(
      sortedBy(ends, (end) => end.angle),
      (end) => end.proportion,
    ),
  );
}

/** A strand of length 0 has no angle. It runs nowhere, so nothing can cross it or go on in it. */
export const hasAngle = (end: Pick<EdgeEnd, 'angle'>): boolean => !Number.isNaN(end.angle);

/** An end crosses when the next or previous end on the same line is at the same position. */
function crossesAt(ends: readonly EdgeEnd[], i: number, within: number): boolean {
  const here = defined(ends[i], 'edge end');
  return [ends[i - 1], ends[i + 1]].some(
    (other) =>
      other !== undefined &&
      hasAngle(here) &&
      hasAngle(other) &&
      near(other.proportion, here.proportion, within),
  );
}

/** Two segments that meet within 1% of an end of one of them. The first one is of the strand that is looked at. */
export interface Touch {
  readonly meeting: Meeting<'tile'>;
  readonly own: SegmentRef;
  readonly other: SegmentRef;
}
export interface SegmentRef {
  readonly strand: number;
  /** Counted from the start. */
  readonly segment: number;
}

/**
 * Where each strand crosses others and itself. Segments that only touch don't count, unless `isCrossing` says so:
 * strands that end or bend at the same place are no crossing for a motif.
 */
export function findCrossings(
  polylines: readonly (readonly Point<'tile'>[])[],
  isCrossing: (touch: Touch) => boolean = () => false,
): readonly (readonly Crossing[])[] {
  const pieces = polylines.map(segmentsOf);
  return pieces.map((own, strand) =>
    own.flatMap((piece, segment) => {
      const found: Crossing[] = [];
      for (const [other, others] of pieces.entries()) {
        for (const [i, otherPiece] of others.entries()) {
          const meeting = intersect(piece, otherPiece);
          if (!meeting) continue;
          if (meeting.kind === 'touching') {
            const touch = { meeting, own: { strand, segment }, other: { strand: other, segment: i } };
            if (!isCrossing(touch)) continue;
          }
          found.push({ point: meeting.point, segment, t: Math.max(0, Math.min(1, meeting.t)), other });
        }
      }
      return sortedBy(found, (crossing) => crossing.t);
    }),
  );
}

export const segmentsOf = <S extends Space>(vertices: readonly Point<S>[]): readonly Line<S>[] =>
  vertices.slice(1).map((vertex, i) => [defined(vertices[i], 'vertex'), vertex]);

export interface Stop {
  readonly point: Point<'tile'>;
  readonly crossing: boolean;
  /** The strands that cross this one here, except for those that end here as well. */
  readonly others: readonly number[];
}

/**
 * Both ends, corners and crossings in order. Neighbours that are within a pixel of each other are one stop,
 * which is where the first of them is and of its kind. The optimizer counts segments along this list.
 */
export function stopsOf(strand: Strand): readonly Stop[] {
  const last = strand.vertices.length - 1;
  const all = strand.vertices.flatMap((vertex, i): Stop[] => {
    const crossing = i === 0 ? strand.start.crosses : i === last ? strand.end.crosses : false;
    const between = strand.crossings
      .filter((c) => c.segment === i)
      .map((c) => ({ point: c.point, crossing: true, others: [c.other] }));
    return [{ point: vertex, crossing, others: [] }, ...between];
  });
  const stops: { readonly first: Stop; readonly others: number[] }[] = [];
  all.forEach((stop, i) => {
    const before = all[i - 1];
    if (before && samePlace(stop.point, before.point, APART)) stops.at(-1)?.others.push(...stop.others);
    else stops.push({ first: stop, others: [...stop.others] });
  });
  return stops.map(({ first: { point, crossing }, others }) => ({
    point: { x: round6(point.x), y: round6(point.y) },
    crossing,
    others,
  }));
}

/** Outer list: split at creases. Inner list: split at slits. */
export function strandLengths(strand: Strand): readonly (readonly number[])[] {
  return segmentsOf(strand.vertices).map(([a, b], segment) => {
    const length = round6(distance(a, b));
    const cuts = [0, ...strand.crossings.filter((c) => c.segment === segment).map((c) => c.t), 1];
    return cuts.slice(1).map((t, i) => round6((t - defined(cuts[i], 'cut')) * length));
  });
}

/**
 * For each strand of `from`, the one in `to` with the same shape, whichever way round it runs.
 * Files list strands in a different order than the generators do.
 */
export function matchStrands(
  from: readonly Strand[],
  to: readonly Strand[],
): readonly (StrandIndex | null)[] {
  const taken = new Set<number>();
  return from.map((strand) => {
    const match = to.findIndex(
      (candidate, i) =>
        !taken.has(i) &&
        candidate.vertices.length === strand.vertices.length &&
        (sameVertices(strand.vertices, candidate.vertices) ||
          sameVertices(strand.vertices, candidate.vertices.toReversed())),
    );
    if (match < 0) return null;
    taken.add(match);
    return strandIndex(match);
  });
}

const sameVertices = (a: readonly Point<'tile'>[], b: readonly Point<'tile'>[]): boolean =>
  a.every((p, i) => samePlace(p, defined(b[i], 'vertex')));
