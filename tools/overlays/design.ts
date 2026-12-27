import { defined } from '../../src/core/brand.ts';
import { apply, type Point } from '../../src/core/geometry/space.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { tracedTiles } from '../../src/core/trace/outline.ts';
import { pathOf } from '../../src/core/trace/path.ts';
import { sectionsOfPath } from '../../src/core/trace/sections.ts';
import { stripViewOf } from '../../src/editor/tracing/stripView.ts';
import { designIn } from '../../src/site/designFile.ts';
import type { Place } from './homography.ts';
import type { Overlay } from './list.ts';

/** A straight part of the middle of a strip, between two crossings or creases. */
export interface Line {
  readonly from: Place;
  readonly to: Place;
  /** Of its paper in the photo. */
  readonly paper: string;
}

/** A visible part of a strip, as wide as the app draws it. */
export interface Piece {
  readonly outline: readonly Place[];
  readonly paper: string;
}

export interface Strips {
  readonly lines: readonly Line[];
  readonly pieces: readonly Piece[];
}

/** The strips of a design, in px on its canvas. */
export async function stripsOf({ design: name, papers }: Overlay): Promise<Strips> {
  const design = await designIn(`gallery/${name}`);
  const index = indexDesign(design);
  const { surfaces, traced } = stripViewOf(design);
  const lines: Line[] = [];
  const pieces: Piece[] = [];
  for (const { group, toCanvas, strips } of surfaces) {
    const tiles = tracedTiles(
      index,
      defined(
        traced.find((one) => one.group === group),
        'traced group',
      ),
    );
    const onCanvas = (place: Point<'group'>): Place => apply(toCanvas, place);
    for (const { strip, color, drawn } of strips) {
      const paper = papers[color ?? ''];
      if (!paper)
        throw new Error(`${name} has strips in ${color ?? 'no color'}, and papers doesn’t say what that is`);
      for (const section of sectionsOfPath(pathOf(strip, tiles))) {
        const places = section.map(({ at }) => onCanvas(at));
        places.slice(1).forEach((to, i) => {
          lines.push({ from: defined(places[i], 'place'), to, paper });
        });
      }
      pieces.push(...drawn.outline.map((outline) => ({ outline: outline.map(onCanvas), paper })));
    }
  }
  return { lines, pieces };
}

/** How many times a square is repeated to each side. More than any photo shows. */
const TIMES = 6;

/** What is in one square of the design, again and again. */
export function repeated(
  { lines, pieces }: Strips,
  { middle, side }: NonNullable<Overlay['repeats']>,
): Strips {
  // What lies on its edge belongs to one side only, however it is rounded.
  const isInside = ({ x, y }: Place) =>
    [x - middle.x, y - middle.y].every((away) => away >= -side / 2 - 0.01 && away < side / 2 - 0.01);
  const once = {
    lines: lines.filter(({ from, to }) => isInside(meanOf([from, to]))),
    pieces: pieces.filter(({ outline }) => isInside(meanOf(outline))),
  };
  const steps = Array.from({ length: 2 * TIMES + 1 }, (_, i) => (i - TIMES) * side);
  const moves = steps.flatMap((x) => steps.map((y) => ({ x, y })));
  const moved = (place: Place, by: Place): Place => ({ x: place.x + by.x, y: place.y + by.y });
  return {
    lines: moves.flatMap((by) =>
      once.lines.map(({ from, to, paper }) => ({ from: moved(from, by), to: moved(to, by), paper })),
    ),
    pieces: moves.flatMap((by) =>
      once.pieces.map(({ outline, paper }) => ({ outline: outline.map((place) => moved(place, by)), paper })),
    ),
  };
}

const meanOf = (places: readonly Place[]): Place => ({
  x: places.reduce((sum, { x }) => sum + x, 0) / places.length,
  y: places.reduce((sum, { y }) => sum + y, 0) / places.length,
});
