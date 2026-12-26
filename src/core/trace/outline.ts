import type { TileId } from '../brand.ts';
import { defined } from '../brand.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';
import type { Design, StripSettings } from '../model/design.ts';
import { type DesignIndex, indexDesign } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import { edgeEnds } from '../pattern/strand.ts';
import { Crossings } from './crossings.ts';
import { findGaps, type StripPieces } from './gaps.ts';
import { nonPlanarTest } from './nonPlanar.ts';
import { Outliner } from './outliner.ts';
import { pathOf } from './path.ts';
import { extendSections, sectionsOfPath } from './sections.ts';
import type { StripOutline, TracedGroup } from './strip.ts';
import type { TileStrands } from './tileStrands.ts';

export type { StripPieces } from './gaps.ts';

/** px. Makes strips touch those that they pass under. */
const CLEARANCE = 0.1;
export const halfWidthFor = (thickness: number): number => thickness / 2 + CLEARANCE;
const thicknessFor = (halfWidth: number): number => Math.max(0, 2 * (halfWidth - CLEARANCE));

/** One outline per strip, in strip order. */
export const outlineStrips = (design: Design, traced: TracedGroup): readonly StripOutline[] =>
  outlinePieces(piecesOf(design, traced), design.settings);

/** The part that takes the width. See `docs/strip-drawing.md`. */
export function outlinePieces(
  pieces: StripPieces,
  { thickness }: Pick<StripSettings, 'thickness'>,
): readonly StripOutline[] {
  const outliner = new Outliner(pieces, halfWidthFor(thickness));
  return pieces.sides.map((_, strip) => outliner.outline(strip));
}

/** The closing width of each gap, the smallest first: the strip width, as in the settings, at which nothing of it is left. */
export const closingWidths = ({ gaps }: StripPieces): readonly number[] =>
  gaps
    .flatMap(({ wavefront }) => wavefront.closesAt() ?? [])
    .map(thicknessFor)
    .sort((a, b) => a - b);

/** px. A strip needs an end behind its last crossing to lie on the other strip there. */
const SHORTEST = 0.1;

/** The same for every width. */
export function piecesOf(design: Design, traced: TracedGroup): StripPieces {
  const index = indexDesign(design);
  const tiles = tracedTiles(index, traced);
  const strips = traced.strips.map((strip) => {
    const path = pathOf(strip, tiles);
    return { strip, path, sections: sectionsOfPath(path) };
  });
  const extension = Math.max(design.settings.extension, SHORTEST / EDGE_UNIT);
  const extended = strips.map(({ strip, sections }) => ({
    ...{ closed: strip.closed, startsOver: strip.startsOver },
    sections: extendSections(sections, strip.extended, extension),
  }));
  return findGaps(extended, new Crossings(index, tiles, strips), nonPlanarTest(index));
}

/** The corners and ends of the middle lines of all strips, with the paper that sticks out at their ends. */
export function middleLines(design: Design, traced: TracedGroup): readonly Point<'group'>[] {
  const tiles = tracedTiles(indexDesign(design), traced);
  return traced.strips
    .map((strip) =>
      extendSections(sectionsOfPath(pathOf(strip, tiles)), strip.extended, design.settings.extension),
    )
    .flatMap((sections) => sections.flat().map(({ at }) => at));
}

export function tracedTiles(index: DesignIndex, traced: TracedGroup): ReadonlyMap<TileId, TileStrands> {
  return new Map(
    index.tiles(traced.group).map((placed) => {
      const strands = defined(traced.strands.get(placed.id), 'strands of a tile');
      const ends = edgeEnds(strands, shapeEdges(placed.def.shape).length);
      return [placed.id, { placed, strands, ends, endsBeforeCropping: ends }];
    }),
  );
}
