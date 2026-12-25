import { defined } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { samePlace } from '../geometry/vector.ts';
import type { Section, StripPoint } from './sections.ts';

/**
 * A part of a strip that can be seen: from one crossing where it goes under, over another strip, to the next
 * one where it goes under. null stands for a jump at a non-planar join. Such an end is not covered by
 * another strip.
 */
export type Piece = readonly (StripPoint | null)[];

/** `isNonPlanar` says whether the strip jumps from one tile to another at a point. */
export function visiblePieces(
  sections: readonly Section[],
  strip: { readonly closed: boolean; readonly startsOver: boolean; readonly firstOver: boolean },
  isNonPlanar: (point: StripPoint) => boolean,
): readonly Piece[] {
  const { closed, startsOver, firstOver } = strip;
  const pairs: Section[][] = [];
  // Each piece is made of two sections with an over crossing between them.
  const pairUp = (rest: readonly Section[]) => {
    for (let i = 0; i < rest.length; i += 2) pairs.push(rest.slice(i, i + 2));
  };
  if (closed && firstOver) {
    pairUp([...sections.slice(1), ...sections.slice(0, 1)]);
  } else if (closed || startsOver) {
    pairUp(sections);
  } else {
    pairUp(sections.slice(0, 1));
    pairUp(sections.slice(1));
  }
  return pairs.flatMap((pair) => splitAtJumps(join(pair, isNonPlanar), isNonPlanar));
}

/** Neighbouring sections share a point, except where the strip jumps. */
function join(pair: readonly Section[], isNonPlanar: (point: StripPoint) => boolean): readonly StripPoint[] {
  return pair.flatMap((section, i) =>
    i === 0 || isNonPlanar(defined(section[0], 'point')) ? section : section.slice(1),
  );
}

/** The strip jumps where two points in a row are on non-planar joins, unless those are at the ends of a piece. */
function splitAtJumps(
  points: readonly StripPoint[],
  isNonPlanar: (point: StripPoint) => boolean,
): readonly Piece[] {
  const pieces: Piece[] = [];
  let rest: Piece = points;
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

/** Whether a piece passes over a point, rather than ending there. */
export function passesOver(
  piece: Piece,
  at: Point<'group'>,
  isNonPlanar: (point: StripPoint) => boolean,
): boolean {
  const crossing = piece.slice(1, -1).find((point) => point && samePlace(point.at, at));
  return crossing ? !isNonPlanar(crossing) : false;
}
