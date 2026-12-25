import type { TileId } from '../brand.ts';
import { defined } from '../brand.ts';
import { roundTo } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';
import { dot, samePlace, subtract } from '../geometry/vector.ts';
import type { Design } from '../model/design.ts';
import { type DesignIndex, indexDesign } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import { edgeEnds } from '../pattern/strand.ts';
import type { Polyline } from './clipper.ts';
import { Crossings } from './crossings.ts';
import { nonPlanarTest } from './nonPlanar.ts';
import type { OutlineCache } from './outlineCache.ts';
import type { Path } from './path.ts';
import { halfWidthFor, type PieceShape, pieceOutline, withoutDoubledEnd } from './pieceOutline.ts';
import { type Piece, passesOver, visiblePieces } from './pieces.ts';
import { extendSections, type StripPoint, sectionsOfPath } from './sections.ts';
import type { Strip, StripOutline, TracedGroup } from './strip.ts';
import type { TileStrands } from './tileStrands.ts';

/**
 * One outline per strip, in strip order. The cache is optional. Pass the same one for all groups of a design,
 * and a new one when the thickness changes.
 */
export function outlineStrips(
  design: Design,
  traced: TracedGroup,
  cache?: OutlineCache,
): readonly StripOutline[] {
  const index = indexDesign(design);
  const { thickness, extension } = design.settings;
  const halfWidth = halfWidthFor(thickness);
  const draw = (piece: PieceShape) => pieceOutline(piece, halfWidth);
  return pieceShapes(index, traced, extension).map((pieces) =>
    pieces.flatMap((piece) => (cache ? cache.outline(piece, draw) : draw(piece))),
  );
}

/** For each strip, its visible pieces and what covers their ends. */
export function pieceShapes(
  index: DesignIndex,
  traced: TracedGroup,
  extension: number,
): readonly (readonly PieceShape[])[] {
  const tiles = tracedTiles(index, traced);
  const strips = traced.strips.map((strip) => {
    const path = pathOf(strip, tiles);
    return { strip, path, sections: sectionsOfPath(path) };
  });
  const crossings = new Crossings(index, tiles, strips);
  const isNonPlanar = nonPlanarTest(index);
  const pieces = strips.map(({ strip, sections }) => [
    ...visiblePieces(extendSections(sections, strip.extended, extension), strip, isNonPlanar),
  ]);

  /** What passes over the end of a piece. Several pieces of one strip are taken as one line. */
  const cover = (end: StripPoint | null | undefined): Piece => {
    const stop = end ? crossings.at(end) : undefined;
    const [other] = stop ? crossings.across(stop) : [];
    if (!end || !other) return [];
    return defined(pieces[other.strip], 'pieces')
      .filter((piece) => passesOver(piece, end.at, isNonPlanar))
      .flat();
  };
  return pieces.map((ofStrip) =>
    ofStrip.map((asTraced, i) => {
      const piece = endingShort(asTraced);
      const shape = {
        line: withoutDoubledEnd(middleLine(piece)),
        coversStart: comesBackTo(piece[0], piece.slice(1)),
        coversEnd: comesBackTo(piece.at(-1), piece.slice(0, -1)),
        startCover: middleLine(endingShort(cover(piece[0]))),
        endCover: middleLine(endingShort(cover(piece.at(-1)))),
      };
      // Legacy quirk: a piece stays turned when it covers others later. That only shows where a strip passes
      // over one point twice, which it can't do if it alternates properly.
      ofStrip[i] = piece;
      return shape;
    }),
  );
}

const middleLine = (piece: Piece): Polyline =>
  piece.flatMap((point): readonly Point<'group'>[] => (point ? [point.at] : []));

const comesBackTo = (end: StripPoint | null | undefined, others: Piece): boolean =>
  others.some((point) => end && point && samePlace(point.at, end.at));

/**
 * Turned so that the shorter end segment comes last. Then pieces that are the same up to moving and turning
 * get the same numbers in an outline cache.
 */
function endingShort(piece: Piece): Piece {
  const line = middleLine(piece);
  const [a, b, y, z] = [line[0], line[1], line.at(-2), line.at(-1)];
  if (!a || !b || !y || !z) return piece;
  return squaredLength(y, z) > squaredLength(a, b) ? piece.toReversed() : piece;
}
const squaredLength = (a: Point<'group'>, b: Point<'group'>) =>
  roundTo(dot(subtract(a, b), subtract(a, b)), 1);

function tracedTiles(index: DesignIndex, traced: TracedGroup): ReadonlyMap<TileId, TileStrands> {
  return new Map(
    index.tiles(traced.group).map((placed) => {
      const strands = defined(traced.strands.get(placed.id), 'strands of a tile');
      const ends = edgeEnds(strands, shapeEdges(placed.def.shape).length);
      return [placed.id, { placed, strands, ends, endsBeforeCropping: ends }];
    }),
  );
}

const pathOf = ({ path, closed }: Strip, tiles: ReadonlyMap<TileId, TileStrands>): Path => ({
  steps: path.map(({ strand, reversed }) => ({
    tile: defined(tiles.get(strand.tile), 'tile'),
    strand: strand.strand,
    reversed,
  })),
  closed,
});
