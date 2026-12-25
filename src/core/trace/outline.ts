import type { EdgeIndex, TileId } from '../brand.ts';
import { assertNever, defined } from '../brand.ts';
import { near, roundTo, sortedBy, TOLERANCE } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';
import { dot, samePlace, subtract } from '../geometry/vector.ts';
import type { Design } from '../model/design.ts';
import { type DesignIndex, indexDesign } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import { edgeEnds, type Strand } from '../pattern/strand.ts';
import type { Polyline } from './clipper.ts';
import { nonPlanarTest } from './nonPlanar.ts';
import type { OutlineCache } from './outlineCache.ts';
import type { Step } from './path.ts';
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
  const isNonPlanar = nonPlanarTest(index);
  const pieces = traced.strips.map((strip) => [...piecesOfStrip(strip, tiles, extension, isNonPlanar)]);
  const stripOf = new Map(
    traced.strips.flatMap((strip, i) =>
      strip.path.map(({ strand }) => [strandKey(strand.tile, strand.strand), i] as const),
    ),
  );

  /** What passes over the end of a piece. Several pieces of one strip are taken as one line. */
  const cover = (end: StripPoint | null | undefined): Piece => {
    const strand = end ? strandAcross(end, index, tiles) : null;
    if (!end || !strand) return [];
    const strip = defined(stripOf.get(strandKey(strand.tile.placed.id, strand.strand)), 'strip of a strand');
    return defined(pieces[strip], 'pieces')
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

const strandKey = (tile: TileId, strand: number) => `${tile}/${strand}`;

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

function piecesOfStrip(
  strip: Strip,
  tiles: ReadonlyMap<TileId, TileStrands>,
  extension: number,
  isNonPlanar: (point: StripPoint) => boolean,
): readonly Piece[] {
  const steps = strip.path.map(
    ({ strand, reversed }): Step => ({
      tile: defined(tiles.get(strand.tile), 'tile'),
      strand: strand.strand,
      reversed,
    }),
  );
  const { closed, startsOver, extended } = strip;
  const { sections, firstCrossing } = sectionsOfPath({ steps, closed });
  return visiblePieces(
    extendSections(sections, extended, extension),
    { closed, startsOver, firstOver: startsOver === (firstCrossing % 2 === 0) },
    isNonPlanar,
  );
}

interface StrandInTile {
  readonly tile: TileStrands;
  readonly strand: number;
}

/** The strand that a strip crosses at one of its points. */
function strandAcross(
  point: StripPoint,
  index: DesignIndex,
  tiles: ReadonlyMap<TileId, TileStrands>,
): StrandInTile | null {
  switch (point.kind) {
    case 'corner':
    case 'extension':
      return null;
    case 'crossing':
      return { tile: point.tile, strand: point.other };
    case 'end': {
      const { tile, strand, end } = point;
      const { edge, proportion, crosses } = end;
      const others = edge === null ? onCropLine(tile.strands, end.point) : (tile.ends[edge] ?? []);
      const sameSpot = others.find(
        (other) => other.strand !== strand && near(other.proportion, proportion, TOLERANCE.proportion),
      );
      if (sameSpot) return { tile, strand: sameSpot.strand };
      return crosses && edge !== null ? acrossEdge(tile, edge, proportion, index, tiles) : null;
    }
    default:
      return assertNever(point);
  }
}

/**
 * px. Ends that are further apart are not at one place of a crop line. The legacy app only compares proportions,
 * and 0.001 of a line comes to this if the line is 10000 px long.
 */
const CROP_LINE_REACH = 10;

/**
 * The ends of strands that were cut off near this point of a crop line. If one crop line cuts both ends of a
 * strand, its second end never crosses anything, and can't cover anything either.
 */
function onCropLine(strands: readonly Strand[], at: Point<'tile'>) {
  const ends = strands.flatMap(({ start, end }, strand) =>
    [start, end]
      .filter((e) => e.edge === null && e.crosses && samePlace(e.point, at, CROP_LINE_REACH))
      .map(({ proportion, angle }) => ({ strand, proportion, angle })),
  );
  return sortedBy(
    sortedBy(ends, (end) => end.angle),
    (end) => end.proportion,
  );
}

/**
 * When the other strand at a crossing was cropped away in this tile, the strip that passes over it is found
 * in the tile across the edge.
 *
 * Legacy quirk: it looks at the same proportion there, though joined edges run in opposite directions. So
 * away from the middle of the edge it finds the wrong strand or none, and the end isn't cut out.
 */
function acrossEdge(
  tile: TileStrands,
  edge: EdgeIndex,
  proportion: number,
  index: DesignIndex,
  tiles: ReadonlyMap<TileId, TileStrands>,
): StrandInTile | null {
  const partner = index.partner({ tile: tile.placed.id, edge });
  if (!partner) return null;
  const other = defined(tiles.get(partner.edge.tile), 'joined tile');
  const end = other.ends[partner.edge.edge]?.find((e) =>
    near(e.proportion, proportion, TOLERANCE.proportion),
  );
  return end ? { tile: other, strand: end.strand } : null;
}
