import { defined } from '../brand.ts';
import { TOLERANCE } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';
import { samePlace } from '../geometry/vector.ts';
import type { Section, StripPoint } from './sections.ts';

/** Points that can be looked up by position, within a pixel. */
export class PointSet {
  readonly #cells = new Map<string, Point<'group'>[]>();
  readonly points: Point<'group'>[] = [];

  add(points: readonly Point<'group'>[]): void {
    for (const p of points) {
      this.points.push(p);
      const key = cellKey(cellOf(p.x), cellOf(p.y));
      const cell = this.#cells.get(key);
      if (cell) cell.push(p);
      else this.#cells.set(key, [p]);
    }
  }
  has(p: Point<'group'>): boolean {
    // Not `x++`: rays that are nearly parallel meet so far away that adding 1 there changes nothing.
    return [-1, 0, 1].some((dx) =>
      [-1, 0, 1].some((dy) =>
        this.#cells.get(cellKey(cellOf(p.x) + dx, cellOf(p.y) + dy))?.some((other) => samePlace(p, other)),
      ),
    );
  }
}
const cellOf = (x: number) => Math.floor(x / TOLERANCE.position);
const cellKey = (x: number, y: number) => `${x},${y}`;

/** Where the strips that were assigned so far go over and under. */
export class Levels {
  readonly over = new PointSet();
  readonly under = new PointSet();
}

export type Decision =
  /** Whether the strip goes over at its first stop. */
  | { readonly kind: 'decided'; readonly firstOver: boolean }
  /** The strip crosses nothing that was assigned before, so either way could turn out to be wrong. */
  | { readonly kind: 'undecided' }
  | { readonly kind: 'contradiction' };

/**
 * A strip alternates between over and under, so its stops are the points where that changes. The even ones are
 * all on one level and the odd ones on the other. At an open end the first or last stop can be a plain end.
 * At a non-planar join the crossing is in two places, and then both count.
 */
export function stopsByParity(
  sections: readonly Section[],
  closed: boolean,
  isNonPlanar: (point: StripPoint) => boolean,
): { readonly even: readonly Point<'group'>[]; readonly odd: readonly Point<'group'>[] } {
  const stops = sections.map((section, i): readonly Point<'group'>[] => {
    const first = defined(section[0], 'start of a section');
    if (i === 0 || !isNonPlanar(first)) return [first.at];
    return [defined(sections[i - 1]?.at(-1), 'end of the section before').at, first.at];
  });
  if (!closed) stops.push([defined(sections.at(-1)?.at(-1), 'last point').at]);
  return {
    even: stops.filter((_, i) => i % 2 === 0).flat(),
    odd: stops.filter((_, i) => i % 2 === 1).flat(),
  };
}

/**
 * Decides over and under for one strip and adds it to the levels. With `strict` off, a strip that crosses
 * nothing assigned so far starts over.
 *
 * Like the legacy app, this misses most contradictions: it finds one only if two even stops disagree, or one
 * is already over and under. The caller doesn't report even that. To fix it, check every stop here, and let
 * traceGroup list the conflicts.
 */
export function decideLevels(
  { even, odd }: { readonly even: readonly Point<'group'>[]; readonly odd: readonly Point<'group'>[] },
  { over, under }: Levels,
  strict: boolean,
): Decision {
  const decide = (firstOver: boolean): Decision => {
    (firstOver ? over : under).add(even);
    (firstOver ? under : over).add(odd);
    return { kind: 'decided', firstOver };
  };
  const touches = (points: readonly Point<'group'>[], level: PointSet) => points.some((p) => level.has(p));

  if (over.points.length === 0) return decide(true);
  if (touches(even, over)) return touches(even, under) ? { kind: 'contradiction' } : decide(false);
  if (touches(even, under) || !strict) return decide(true);
  if (touches(odd, over)) return decide(true);
  if (touches(odd, under)) return decide(false);
  return { kind: 'undecided' };
}
