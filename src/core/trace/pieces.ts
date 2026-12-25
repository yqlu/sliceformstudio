import { defined } from '../brand.ts';
import type { Section, StripPoint } from './sections.ts';

/**
 * A part of a strip that can be seen: from one crossing where it goes under, over another strip, to the next
 * one where it goes under. null stands for a jump at a non-planar join. Such an end is not covered by
 * another strip.
 */
export interface Piece {
  readonly points: readonly (StripPoint | null)[];
  /** The positions of the sections that it is made of. null if it is only a part of them, because the strip jumps. */
  readonly sections: readonly number[] | null;
}
type Points = Piece['points'];

/** `isNonPlanar` says whether the strip jumps from one tile to another at a point. */
export function visiblePieces(
  sections: readonly Section[],
  { closed, startsOver }: { readonly closed: boolean; readonly startsOver: boolean },
  isNonPlanar: (point: StripPoint) => boolean,
): readonly Piece[] {
  const pairs: number[][] = [];
  // Each piece is made of two sections with an over crossing between them.
  const pairUp = (rest: readonly number[]) => {
    for (let i = 0; i < rest.length; i += 2) pairs.push(rest.slice(i, i + 2));
  };
  const all = sections.map((_, i) => i);
  if (closed && startsOver) {
    pairUp([...all.slice(1), ...all.slice(0, 1)]);
  } else if (closed || startsOver) {
    pairUp(all);
  } else {
    pairUp(all.slice(0, 1));
    pairUp(all.slice(1));
  }
  return pairs.flatMap((pair) => {
    const points = join(
      pair.map((i) => defined(sections[i], 'section')),
      isNonPlanar,
    );
    const parts = splitAtJumps(points, isNonPlanar);
    return parts.map((part): Piece => ({ points: part, sections: parts.length === 1 ? pair : null }));
  });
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
): readonly Points[] {
  const pieces: Points[] = [];
  let rest: Points = points;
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
