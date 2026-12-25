import type { TileId } from '../brand.ts';
import { defined } from '../brand.ts';
import { polygonArea } from '../geometry/polygon.ts';
import type { Point } from '../geometry/space.ts';
import { samePlace } from '../geometry/vector.ts';
import type { Design, StripSettings } from '../model/design.ts';
import { type DesignIndex, indexDesign } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import { edgeEnds } from '../pattern/strand.ts';
import { type Polyline, type Region, subtract, union, widen } from './clipper.ts';
import { type Band, changesIn } from './closedGaps.ts';
import { Crossings } from './crossings.ts';
import { findGaps, type Gap } from './gaps.ts';
import { nonPlanarTest } from './nonPlanar.ts';
import { pathOf } from './path.ts';
import { halfWidthFor, OVERLAP, type PieceShape, pieceOutliner } from './pieceOutline.ts';
import { type Piece, visiblePieces } from './pieces.ts';
import { extendSections, type StripPoint, sectionsOfPath } from './sections.ts';
import type { StripOutline, TracedGroup } from './strip.ts';
import { tilesOn } from './surfaceTiles.ts';
import type { TileStrands } from './tileStrands.ts';

/** What the strips of a group are drawn from. */
export interface StripPieces {
  /** For each strip, in strip order, its visible pieces and what covers their ends. */
  readonly strips: readonly (readonly PieceShape[])[];
  readonly gaps: readonly GapBetweenPieces[];
}

interface GapBetweenPieces {
  readonly gap: Gap;
  /** For each side, the piece that it is part of. */
  readonly pieces: readonly PieceRef[];
}

interface PieceRef {
  readonly strip: number;
  readonly piece: number;
}

/** One outline per strip, in strip order. */
export const outlineStrips = (design: Design, traced: TracedGroup): readonly StripOutline[] =>
  outlinePieces(piecesOf(design, traced), design.settings);

/** The part that takes the width. Finding the pieces takes almost as long, so keep them for the next width. */
export function outlinePieces(
  { strips, gaps }: StripPieces,
  { thickness }: Pick<StripSettings, 'thickness'>,
): readonly StripOutline[] {
  const halfWidth = halfWidthFor(thickness);
  const { outline, inFull } = pieceOutliner(halfWidth);
  const regions = strips.map((pieces) => pieces.map(outline));
  const changed = new Map<string, { readonly gains: Region[]; readonly losses: Region[] }>();
  const changesOf = ({ strip, piece }: PieceRef) => {
    const key = `${strip}/${piece}`;
    const known = changed.get(key) ?? { gains: [], losses: [] };
    changed.set(key, known);
    return known;
  };
  const bands = [new Map<PieceShape, Band>(), new Map<PieceShape, Band>()];
  const bandOf = ({ strip, piece }: PieceRef, goesOn: boolean): Band => {
    const own = defined(strips[strip]?.[piece], 'piece');
    const known = bands[Number(goesOn)]?.get(own);
    if (known) return known;
    const line = goesOn ? withNeighbours(defined(strips[strip], 'strip'), piece) : own.line;
    const band = { plain: inFull(own.line), line, wider: widen([line], halfWidth + OVERLAP) };
    bands[Number(goesOn)]?.set(own, band);
    return band;
  };
  for (const { gap, pieces } of gaps) {
    const { gains, losses } = changesIn(gap, halfWidth, (side) =>
      // Three strips meet in the middle also where one of them has already gone under another one. In a larger gap,
      // a strip that goes on there gets to other gaps.
      bandOf(defined(pieces[side], 'piece of a side'), gap.sides.length === 3),
    );
    for (const { side, region } of gains) changesOf(defined(pieces[side], 'piece')).gains.push(region);
    for (const { side, region } of losses) changesOf(defined(pieces[side], 'piece')).losses.push(region);
  }
  const isVisible = (polygon: Polyline) => polygonArea(polygon) > SMALLEST;
  return regions.map((pieces, strip) =>
    pieces.flatMap((region, piece) => {
      const { gains = [], losses = [] } = changed.get(`${strip}/${piece}`) ?? {};
      const left = losses.length > 0 ? subtract(region, losses.flat()) : region;
      return (gains.length > 0 ? union(left, gains.flat()) : left).filter(isVisible);
    }),
  );
}

/** px². Rounding leaves slivers where areas are cut and put together. They can't be seen, but their outlines can. */
const SMALLEST = 0.01;

/** The middle line of a piece, and how the strip goes on straight after it on both ends, unless it jumps there. */
function withNeighbours(pieces: readonly PieceShape[], piece: number): Polyline {
  const line = defined(pieces[piece], 'piece').line;
  const [start, end] = [line[0], line.at(-1)];
  const before = pieces.at(piece - 1)?.line ?? [];
  const after = pieces[(piece + 1) % pieces.length]?.line ?? [];
  const [comesFrom, goesTo] = [before.at(-1), after[0]];
  const isSame = (a: Polyline[number] | undefined, b: Polyline[number] | undefined) =>
    a !== undefined && b !== undefined && samePlace(a, b, 1e-6);
  return [
    ...(pieces.length > 1 && isSame(comesFrom, start) ? before.slice(-2, -1) : []),
    ...line,
    ...(pieces.length > 1 && isSame(end, goesTo) ? after.slice(1, 2) : []),
  ];
}

/** The same for every width. */
export function piecesOf(design: Design, traced: TracedGroup): StripPieces {
  const index = indexDesign(design);
  const { extension } = design.settings;
  const tiles = tracedTiles(index, traced);
  const strips = traced.strips.map((strip) => {
    const path = pathOf(strip, tiles);
    return { strip, path, sections: sectionsOfPath(path) };
  });
  const crossings = new Crossings(index, tiles, strips);
  const isNonPlanar = nonPlanarTest(index);
  const extended = strips.map(({ strip, sections }) => ({
    strip,
    sections: extendSections(sections, strip.extended, extension),
  }));
  const pieces = extended.map(({ strip, sections }) =>
    visiblePieces(sections, strip, isNonPlanar).map((points) => ({ points, line: middleLine(points) })),
  );

  /** What passes over the end of a piece. */
  const coversOf = (end: StripPoint | null | undefined): readonly Polyline[] => {
    const stop = end ? crossings.at(end) : undefined;
    const others = stop ? crossings.across(stop) : [];
    const [other] = others;
    if (!other) return [];
    return defined(pieces[other.strip], 'pieces')
      .filter(({ points }) =>
        // By the crossing and not by the place: a strip that crosses itself can have a corner right beside it.
        points.slice(1, -1).some((point) => {
          const passed = point ? crossings.at(point) : undefined;
          return passed && others.includes(passed) && point && !isNonPlanar(point);
        }),
      )
      .map(({ line }) => line);
  };
  const shapes = pieces.map((ofStrip) =>
    ofStrip.map(({ points, line }) => {
      const [start, end] = [points[0], points.at(-1)];
      // Goes by crossings, because the piece can also have a corner right next to its end.
      const coversOwn = (point: StripPoint | null | undefined) => {
        const stop = point ? crossings.at(point) : undefined;
        const across = stop ? crossings.across(stop) : [];
        return points.slice(1, -1).some((other) => {
          const passed = other ? crossings.at(other) : undefined;
          return passed !== undefined && across.includes(passed);
        });
      };
      return {
        line,
        coversStart: coversOwn(start),
        coversEnd: coversOwn(end),
        startCovers: coversOf(start),
        endCovers: coversOf(end),
      };
    }),
  );
  const gaps = findGaps(extended, crossings).flatMap((gap) => {
    // Where two strips cross twice in a row, each crossing already decides on its own side.
    if (gap.sides.length < 3) return [];
    const own = gap.sides.map(({ strip, section }) => {
      const end = extended[strip]?.sections[section]?.at(-1);
      return {
        strip,
        piece: (pieces[strip] ?? []).findIndex(({ points }) => end && points.lastIndexOf(end) > 0),
      };
    });
    return own.every(({ piece }) => piece >= 0) ? [{ gap, pieces: own }] : [];
  });
  return { strips: shapes, gaps };
}

/**
 * Without points that are there twice. The end of a strip without extensions is one, and so are two crossings
 * of three strands in one point.
 */
function middleLine(piece: Piece): Polyline {
  const line = piece.flatMap((point): readonly Point<'group'>[] => (point ? [point.at] : []));
  return line.filter((point, i) => {
    const before = line[i - 1];
    return !before || !samePlace(before, point, 1e-6);
  });
}

function tracedTiles(index: DesignIndex, traced: TracedGroup): ReadonlyMap<TileId, TileStrands> {
  return new Map(
    tilesOn(index, index.surface(traced.group)).map((placed) => {
      const strands = defined(traced.strands.get(placed.id), 'strands of a tile');
      const ends = edgeEnds(strands, shapeEdges(placed.def.shape).length);
      return [placed.id, { placed, strands, ends, endsBeforeCropping: ends }];
    }),
  );
}
