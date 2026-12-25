import type { TileId } from '../brand.ts';
import { defined } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { samePlace } from '../geometry/vector.ts';
import type { Design, StripSettings } from '../model/design.ts';
import { type DesignIndex, indexDesign } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import { edgeEnds } from '../pattern/strand.ts';
import type { Polyline } from './clipper.ts';
import { Crossings } from './crossings.ts';
import { nonPlanarTest } from './nonPlanar.ts';
import { pathOf } from './path.ts';
import { halfWidthFor, type PieceShape, pieceOutliner } from './pieceOutline.ts';
import { type Piece, passesOver, visiblePieces } from './pieces.ts';
import { extendSections, type StripPoint, sectionsOfPath } from './sections.ts';
import type { StripOutline, TracedGroup } from './strip.ts';
import type { TileStrands } from './tileStrands.ts';

/** For each strip, in strip order, its visible pieces and what covers their ends. */
export type StripPieces = readonly (readonly PieceShape[])[];

/** One outline per strip, in strip order. */
export const outlineStrips = (design: Design, traced: TracedGroup): readonly StripOutline[] =>
  outlinePieces(piecesOf(design, traced), design.settings);

/** The part that takes the width. Finding the pieces takes almost as long, so keep them for the next width. */
export function outlinePieces(
  strips: StripPieces,
  { thickness }: Pick<StripSettings, 'thickness'>,
): readonly StripOutline[] {
  const outline = pieceOutliner(halfWidthFor(thickness));
  return strips.map((pieces) => pieces.flatMap(outline));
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
  const pieces = strips.map(({ strip, sections }) =>
    visiblePieces(extendSections(sections, strip.extended, extension), strip, isNonPlanar).map((points) => ({
      points,
      line: middleLine(points),
    })),
  );

  /** What passes over the end of a piece. */
  const coversOf = (end: StripPoint | null | undefined): readonly Polyline[] => {
    const stop = end ? crossings.at(end) : undefined;
    const [other] = stop ? crossings.across(stop) : [];
    if (!end || !other) return [];
    return defined(pieces[other.strip], 'pieces')
      .filter(({ points }) => passesOver(points, end.at, isNonPlanar))
      .map(({ line }) => line);
  };
  return pieces.map((ofStrip) =>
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
    index.tiles(traced.group).map((placed) => {
      const strands = defined(traced.strands.get(placed.id), 'strands of a tile');
      const ends = edgeEnds(strands, shapeEdges(placed.def.shape).length);
      return [placed.id, { placed, strands, ends, endsBeforeCropping: ends }];
    }),
  );
}
