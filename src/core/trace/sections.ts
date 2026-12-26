import { defined } from '../brand.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import { apply, type Point } from '../geometry/space.ts';
import { add, norm, samePlace, scale, subtract } from '../geometry/vector.ts';
import type { StrandEnd } from '../pattern/strand.ts';
import { APART } from '../tolerances.ts';
import { crossesBetween, type Path, type Step, strandOf } from './path.ts';
import type { TileStrands } from './tileStrands.ts';

/** One point on the middle line of a strip. */
export type StripPoint =
  | {
      readonly kind: 'end';
      readonly at: Point<'group'>;
      readonly tile: TileStrands;
      readonly strand: number;
      readonly atStart: boolean;
      /** The strip leaves the tile here. Otherwise it comes in. */
      readonly leaves: boolean;
      readonly end: StrandEnd;
    }
  | {
      readonly kind: 'crossing';
      readonly at: Point<'group'>;
      readonly tile: TileStrands;
      readonly strand: number;
      /** Position in the strand's list of crossings. */
      readonly crossing: number;
    }
  | { readonly kind: 'corner' | 'extension'; readonly at: Point<'group'> };

/** The part of a strip from one crossing to the next, including both. */
export type Section = readonly StripPoint[];

export interface StripSections {
  readonly path: Path;
  readonly sections: readonly Section[];
}

/** In the direction of the strip. */
function sectionsOfStep(step: Step): readonly Section[] {
  const { tile, strand, reversed } = step;
  const { start, end, vertices, crossings } = strandOf(step);
  const toGroup = (p: Point<'tile'>) => apply(tile.placed.toGroup, p);
  const sections: StripPoint[][] = [];
  let section: StripPoint[] = [
    { kind: 'end', at: toGroup(start.point), tile, strand, atStart: true, leaves: reversed, end: start },
  ];
  vertices.slice(1).forEach((vertex, segment) => {
    crossings.forEach((crossing, i) => {
      if (crossing.segment !== segment) return;
      const point: StripPoint = { kind: 'crossing', at: toGroup(crossing.point), tile, strand, crossing: i };
      sections.push([...section, point]);
      section = [point];
    });
    const isLast = segment === vertices.length - 2;
    section.push(
      isLast
        ? { kind: 'end', at: toGroup(end.point), tile, strand, atStart: false, leaves: !reversed, end }
        : { kind: 'corner', at: toGroup(vertex) },
    );
  });
  sections.push(section);
  return reversed ? sections.map((s) => s.toReversed()).reverse() : sections;
}

/**
 * Cuts a strip up at its crossings. Those of an open strip start and end where the strip does. Those of a closed
 * one start at its first crossing and lead back there. A closed strip without crossings is a single section.
 */
export function sectionsOfPath({ steps, closed }: Path): readonly Section[] {
  const sections = joinSteps(steps);
  const [first, last] = [defined(steps[0], 'first strand'), defined(steps.at(-1), 'last strand')];
  if (!closed || sections.length === 1 || crossesBetween(last, first)) return sections;
  // The path begins between two crossings, so its last section goes on in its first one.
  const [start = [], ...others] = sections;
  return [...others.slice(0, -1), goOn(defined(others.at(-1), 'last section'), start)];
}

function joinSteps(steps: readonly Step[]): readonly Section[] {
  const sections: Section[] = [];
  steps.forEach((step, i) => {
    const own = sectionsOfStep(step);
    const before = steps[i - 1];
    if (!before || crossesBetween(before, step)) {
      sections.push(...own);
    } else {
      const [start = [], ...rest] = own;
      sections.push(goOn(defined(sections.pop(), 'section before'), start), ...rest);
    }
  });
  return sections;
}

/** The point where they meet is there once, unless the strip jumps at a link. */
function goOn(section: Section, next: Section): Section {
  const [end, start] = [defined(section.at(-1), 'end'), defined(next[0], 'start')];
  return [...section, ...(samePlace(end.at, start.at, APART) ? next.slice(1) : next)];
}

/**
 * Cuts points of a strip apart where it jumps from one tile to another. `isNonPlanar` says whether an end is at such a link. A
 * strip can also run straight from one link to the next within a tile.
 */
export function splitAtJumps(
  points: readonly StripPoint[],
  isNonPlanar: (point: StripPoint) => boolean,
): readonly (readonly StripPoint[])[] {
  const isJump = (one: StripPoint | undefined, other: StripPoint) =>
    one?.kind === 'end' && one.leaves && isNonPlanar(one) && isNonPlanar(other);
  const starts = points.flatMap((point, i) => (i === 0 || isJump(points[i - 1], point) ? [i] : []));
  return starts.map((start, i) => points.slice(start, starts[i + 1]));
}

/**
 * Paper that sticks out past the crossing at the end of an open strip, so that there is room for the slit.
 * `extension` is in edge units.
 */
export function extendSections(
  sections: readonly Section[],
  extended: { readonly start: boolean; readonly end: boolean },
  extension: number,
): readonly Section[] {
  const turned = (all: readonly Section[]) => all.map((section) => section.toReversed()).reverse();
  const atEnd = extended.end ? extendEnd(sections, extension * EDGE_UNIT) : sections;
  return extended.start ? turned(extendEnd(turned(atEnd), extension * EDGE_UNIT)) : atEnd;
}

function extendEnd(sections: readonly Section[], extension: number): readonly Section[] {
  const last = defined(sections.at(-1), 'last section');
  const end = defined(last.at(-1), 'end');
  const along = subtract(end.at, pointBefore(end, sections));
  const length = norm(along);
  // Cropping can leave a piece of length 0 at the end, which has no direction.
  const by = length > 0 ? extension / length : 0;
  const tip: StripPoint = { kind: 'extension', at: add(end.at, scale(along, by)) };
  if (end.kind !== 'end' || end.end.crosses) return [...sections, [end, tip]];
  // The strip crosses nothing at a plain end, which is just behind its last crossing. It only needs the point if it bends.
  const upToEnd = end.end.bend ? last : last.slice(0, -1);
  return [...sections.slice(0, -1), [...upToEnd, tip]];
}

/** A point from which the strip leads straight to its end. */
function pointBefore(end: StripPoint, sections: readonly Section[]): Point<'group'> {
  if (end.kind === 'end' && end.end.bend) {
    return apply(end.tile.placed.toGroup, add(end.end.point, end.end.bend.heading));
  }
  // Crossings don't tell the direction. One can be right at the end, on either side of it by rounding.
  const before = sections
    .flat()
    .slice(0, -1)
    .findLast(({ kind }) => kind !== 'crossing');
  return defined(before, 'point before the end').at;
}
