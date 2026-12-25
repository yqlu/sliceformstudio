import type { TileId } from '../brand.ts';
import { defined } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { samePlace } from '../geometry/vector.ts';
import type { Design, StripSettings } from '../model/design.ts';
import { type DesignIndex, indexDesign } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import { edgeEnds } from '../pattern/strand.ts';
import { type Polyline, subtract } from './clipper.ts';
import { Crossings } from './crossings.ts';
import { FaceOutliner } from './faceOutline.ts';
import { type Faces, facesOf, type Place } from './faces.ts';
import { nonPlanarTest } from './nonPlanar.ts';
import { pathOf } from './path.ts';
import { halfWidthFor, type PieceShape, pieceOutliner, thicknessFor, visible } from './pieceOutline.ts';
import { type Piece, visiblePieces } from './pieces.ts';
import { extendSections, type StripPoint, sectionsOfPath } from './sections.ts';
import type { StripOutline, TracedGroup } from './strip.ts';
import type { TileStrands } from './tileStrands.ts';

/** What the strips of a group are drawn from. */
export interface StripPieces {
  /** For each strip, in strip order, its visible pieces and what covers their ends. */
  readonly strips: readonly (readonly StripPiece[])[];
  readonly faces: Faces;
}

export interface StripPiece extends PieceShape {
  /** The positions of its sections. null if the strip jumps in one of them. */
  readonly sections: readonly number[] | null;
}

/** One outline per strip, in strip order. */
export const outlineStrips = (design: Design, traced: TracedGroup): readonly StripOutline[] =>
  outlinePieces(piecesOf(design, traced), design.settings);

/** The part that takes the width. See `docs/strip-drawing.md`. */
export function outlinePieces(
  { strips, faces }: StripPieces,
  { thickness }: Pick<StripSettings, 'thickness'>,
): readonly StripOutline[] {
  const halfWidth = halfWidthFor(thickness);
  const byFaces = new FaceOutliner(faces, halfWidth);
  const alone = pieceOutliner(halfWidth);
  const drawn = strips.map((pieces, strip) =>
    pieces.map((piece) => ({ piece, outline: piece.sections && byFaces.outline(strip, piece.sections) })),
  );
  // Without faces, a piece is drawn in its full width. Those that pass under it have to end there.
  const full = new Map(
    drawn.flat().flatMap(({ piece, outline }) => (outline ? [] : [[piece.line, alone(piece)] as const])),
  );
  return drawn.map((pieces) =>
    pieces.flatMap(({ piece, outline }) => {
      if (!outline) return full.get(piece.line) ?? [];
      const covers = [...piece.startCovers, ...piece.endCovers].flatMap((line) => full.get(line) ?? []);
      return covers.length > 0 ? visible(subtract(outline, covers)) : outline;
    }),
  );
}

/**
 * The closing width of each gap between strips, the smallest first: the strip width, as in the settings, at which nothing of the
 * gap is left. Only what has crossings of two strips all around it is a gap here. Openings at the rim aren't.
 */
export const closingWidths = ({ faces }: StripPieces): readonly number[] =>
  faces.all
    .filter(({ isGap, rings }) => isGap && rings.flat().every(({ from }) => !UNSURE.has(from.kind)))
    .flatMap(({ wavefront }) => wavefront.closesAt() ?? [])
    .map(thicknessFor)
    .sort((a, b) => a - b);

const UNSURE: ReadonlySet<Place['kind']> = new Set(['overlap', 'unclear']);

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
    visiblePieces(sections, strip, isNonPlanar).map((piece) => ({
      ...piece,
      line: middleLine(piece.points),
    })),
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
    ofStrip.map(({ points, line, sections }): StripPiece => {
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
        sections,
        coversStart: coversOwn(start),
        coversEnd: coversOwn(end),
        startCovers: coversOf(start),
        endCovers: coversOf(end),
      };
    }),
  );
  return { strips: shapes, faces: facesOf(extended, crossings, isNonPlanar) };
}

/**
 * Without points that are there twice. The end of a strip without extensions is one, and so are two crossings
 * of three strands in one point.
 */
function middleLine(points: Piece['points']): Polyline {
  const line = points.flatMap((point): readonly Point<'group'>[] => (point ? [point.at] : []));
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
