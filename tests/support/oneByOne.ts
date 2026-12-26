/**
 * The way the legacy app draws strips, for comparing with its recordings: each piece alone in its full width, without what
 * passes over its ends, also where others have met it.
 */
import { defined } from '../../src/core/brand.ts';
import { polygonArea } from '../../src/core/geometry/polygon.ts';
import { add, subtract as difference, distance, samePlace, scale } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { APART } from '../../src/core/tolerances.ts';
import { type Polyline, type Region, subtract, union, widen } from '../../src/core/trace/clipper.ts';
import { Crossings } from '../../src/core/trace/crossings.ts';
import { nonPlanarTest } from '../../src/core/trace/nonPlanar.ts';
import { halfWidthFor, tracedTiles } from '../../src/core/trace/outline.ts';
import { pathOf } from '../../src/core/trace/path.ts';
import {
  extendSections,
  type Section,
  type StripPoint,
  sectionsOfPath,
} from '../../src/core/trace/sections.ts';
import type { StripOutline, TracedGroup } from '../../src/core/trace/strip.ts';
import { visiblePieces } from './visiblePieces.ts';

/** Everything the outline of one visible piece of a strip depends on, besides its width. */
export interface PieceShape {
  /** Middle line of the piece. */
  readonly line: Polyline;
  /** The piece passes over its own first or last point, so it covers that end itself. */
  readonly coversStart: boolean;
  readonly coversEnd: boolean;
  /** Middle lines of the pieces that pass over its ends. */
  readonly startCovers: readonly Polyline[];
  readonly endCovers: readonly Polyline[];
}

export function outlinesOneByOne(design: Design, traced: TracedGroup): readonly StripOutline[] {
  const draw = pieceOutliner(halfWidthFor(design.settings.thickness));
  return shapesOf(design, traced).map((pieces) => pieces.flatMap(draw));
}

function shapesOf(design: Design, traced: TracedGroup): readonly (readonly PieceShape[])[] {
  const index = indexDesign(design);
  const tiles = tracedTiles(index, traced);
  const strips = traced.strips.map((strip) => {
    const path = pathOf(strip, tiles);
    return { strip, path, sections: sectionsOfPath(path) };
  });
  const crossings = new Crossings(index, tiles, strips);
  const isNonPlanar = nonPlanarTest(index);
  const pieces = strips.map(({ strip, sections: own }) => {
    const sections = extendSections(own, strip.extended, design.settings.extension);
    return visiblePieces(sections.length, strip)
      .map((positions) => positions.map((position) => defined(sections[position], 'section')))
      .flatMap((ofPiece) => splitAtJumps(join(ofPiece, isNonPlanar), isNonPlanar))
      .map((points) => ({ points, line: middleLine(points) }));
  });
  const acrossAt = (point: StripPoint | null | undefined) => {
    const stop = point ? crossings.at(point) : undefined;
    return stop ? crossings.across(stop) : [];
  };
  const passes = (points: Points, across: ReturnType<typeof acrossAt>, isCounted: typeof isNonPlanar) =>
    points.slice(1, -1).some((point) => {
      const passed = point ? crossings.at(point) : undefined;
      return passed !== undefined && across.includes(passed) && point && isCounted(point);
    });
  const coversOf = (end: StripPoint | null | undefined): readonly Polyline[] => {
    const across = acrossAt(end);
    return across
      .slice(0, 1)
      .flatMap(({ strip }) => defined(pieces[strip], 'pieces'))
      .filter(({ points }) => passes(points, across, (point) => !isNonPlanar(point)))
      .map(({ line }) => line);
  };
  return pieces.map((ofStrip) =>
    ofStrip.map(({ points, line }): PieceShape => {
      const [start, end] = [points[0], points.at(-1)];
      return {
        line,
        coversStart: passes(points, acrossAt(start), () => true),
        coversEnd: passes(points, acrossAt(end), () => true),
        startCovers: coversOf(start),
        endCovers: coversOf(end),
      };
    }),
  );
}

/** null stands for a jump at a non-planar join. Such an end is not covered by another strip. */
type Points = readonly (StripPoint | null)[];

/** Neighbouring sections share a point, except where the strip jumps. */
const join = (sections: readonly Section[], isNonPlanar: (point: StripPoint) => boolean): Points =>
  sections.flatMap((section, i) =>
    i === 0 || isNonPlanar(defined(section[0], 'point')) ? section : section.slice(1),
  );

/** The strip jumps where two points in a row are on non-planar joins, unless those are at the ends of a piece. */
function splitAtJumps(points: Points, isNonPlanar: (point: StripPoint) => boolean): readonly Points[] {
  const pieces: Points[] = [];
  let rest = points;
  for (;;) {
    const jump = rest.findIndex((point, i) => {
      const next = rest[i + 1];
      return i > 0 && i < rest.length - 2 && point && next && isNonPlanar(point) && isNonPlanar(next);
    });
    if (jump < 0) return [...pieces, rest];
    pieces.push([...rest.slice(0, jump + 1), null]);
    rest = [null, ...rest.slice(jump + 1)];
  }
}

/** Without points that are there twice. */
function middleLine(points: Points): Polyline {
  const line = points.flatMap((point) => (point ? [point.at] : []));
  return line.filter((at, i) => i === 0 || !samePlace(defined(line[i - 1], 'point'), at, 1e-6));
}

/** px². Rounding leaves smaller slivers where areas are cut. */
const SMALLEST = 0.01;
const visible = (region: Region): Region => region.filter((polygon) => polygonArea(polygon) > SMALLEST);

/** px. Keeps a seam from showing where two areas meet. */
const OVERLAP = 0.01;

/**
 * Draws pieces without the parts that are covered by those that pass over their ends, and without looking at what else is
 * around them. Widening a line takes most of the time, so it happens only once for each: pass the same object for a piece and
 * for what it covers.
 */
export function pieceOutliner(halfWidth: number): (shape: PieceShape) => Region {
  const widened = new Map<Polyline, Region>();
  const inFull = (line: Polyline): Region => {
    const region = widened.get(line) ?? widen([line], halfWidth);
    widened.set(line, region);
    return region;
  };
  return (shape) => {
    const { line, coversStart, coversEnd, startCovers, endCovers } = shape;
    if (line.length < 2) return [];
    const region = coversStart || coversEnd ? overOwnEnds(shape, halfWidth) : inFull(line);
    const cut = [
      ...(coversStart ? [] : startCovers.map((cover) => coverAtStart(cover, line))),
      ...(coversEnd ? [] : endCovers.map((cover) => coverAtStart(cover, line.toReversed()))),
    ]
      // One that is all in one place covers nothing.
      .filter((cover) => cover.length >= 2)
      .flatMap(inFull);
    return cut.length > 0 ? visible(subtract(region, cut)) : region;
  };
}

/**
 * The part of a cover that counts for the start of a piece. Where two strips cross twice in a row, the piece is on top at the
 * other crossing, so the cover ends halfway to there.
 */
function coverAtStart(cover: Polyline, piece: Polyline): Polyline {
  const start = defined(piece[0], 'start');
  const isOnPiece = (end: Polyline[number] | undefined) =>
    end !== undefined && piece.slice(1).some((point) => samePlace(point, end, APART));
  const left = isOnPiece(cover[0]) ? fromHalfway(cover, start) : cover;
  return isOnPiece(cover.at(-1)) ? fromHalfway(left.toReversed(), start).toReversed() : left;
}

/** A line without the first half of the way to a point on it. */
function fromHalfway(line: Polyline, to: Polyline[number]): Polyline {
  const nearest = Math.min(...line.map((point) => distance(point, to)));
  const way = line.slice(0, line.findIndex((point) => distance(point, to) === nearest) + 1);
  const lengths = way.slice(1).map((point, i) => distance(defined(way[i], 'point'), point));
  let left = lengths.reduce((a, b) => a + b, 0) / 2;
  for (const [i, length] of lengths.entries()) {
    if (left < length) {
      const [from, next] = [defined(way[i], 'point'), defined(way[i + 1], 'point')];
      return [add(from, scale(difference(next, from), left / length)), ...line.slice(i + 1)];
    }
    left -= length;
  }
  return line;
}

/** Cuts the rest of a piece out of the end segments that it passes over. */
function overOwnEnds({ line, coversStart, coversEnd }: PieceShape, halfWidth: number): Region {
  const first = (from: Polyline): Region =>
    subtract(widen([from.slice(0, 2)], halfWidth), widen([from.slice(2)], halfWidth + OVERLAP));
  let rest = line;
  if (coversStart) rest = afterStart(rest);
  if (coversEnd) rest = afterStart(rest.toReversed()).toReversed();
  return union(
    [...(coversStart ? first(line) : []), ...(coversEnd ? first(line.toReversed()) : [])],
    widen([rest], halfWidth),
  );
}

/** Without the first segment, except for a little bit that keeps a seam from showing. */
function afterStart(line: Polyline): Polyline {
  const [first, second] = [defined(line[0], 'start'), defined(line[1], 'second point')];
  const before = {
    x: second.x + 0.01 * (first.x - second.x),
    y: second.y + 0.01 * (first.y - second.y),
  };
  return [before, ...line.slice(1)];
}
