import { roundTo } from '../geometry/numeric.ts';
import { type Affine, apply, compose, invert, rotation, translation } from '../geometry/space.ts';
import type { Polyline, Region } from './clipper.ts';
import type { PieceShape } from './pieceOutline.ts';

/** px. Decimals of the coordinates that decide whether two pieces share an outline. */
const DIGITS = 1;

/**
 * Remembers outlines of pieces that are the same up to moving and turning, which most pieces of a design are.
 *
 * Shapes are compared to 0.1 px, so an outline can come from a slightly different piece that was drawn
 * earlier. Use one cache for one thickness only.
 */
export class OutlineCache {
  readonly #outlines = new Map<string, Region>();

  outline(piece: PieceShape, compute: (piece: PieceShape) => Region): Region {
    const [from, to] = [piece.line[0], piece.line[1]];
    if (!from || !to) return compute(piece);
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const toGroup: Affine<'group', 'group'> = compose(
      translation<'group'>(from.x, from.y),
      rotation<'group'>(angle),
    );
    const fromGroup = invert(toGroup);
    const key = [piece.line, piece.startCover, piece.endCover]
      .map((line) =>
        line.map((p) => {
          const { x, y } = apply(fromGroup, p);
          return `${roundTo(x, DIGITS)},${roundTo(y, DIGITS)}`;
        }),
      )
      .map((line) => line.join(' '))
      .join('|');
    const known = this.#outlines.get(key);
    if (known) return move(known, toGroup);
    const outline = compute(piece);
    this.#outlines.set(key, move(outline, fromGroup));
    return outline;
  }
}

const move = (region: Region, by: Affine<'group', 'group'>): Region =>
  region.map((line: Polyline) => line.map((p) => apply(by, p)));
