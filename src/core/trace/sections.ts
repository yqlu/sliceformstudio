import type { TileId } from '../brand.ts';
import { defined } from '../brand.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import { apply, type Point } from '../geometry/space.ts';
import { add, norm, samePlace, scale, subtract } from '../geometry/vector.ts';
import type { StrandEnd } from '../pattern/strand.ts';
import { crossesBetween, type Path, pathOf, type Step, strandOf } from './path.ts';
import type { Strip } from './strip.ts';
import type { TileStrands } from './tileStrands.ts';

/** One point on the middle line of a strip. */
export type StripPoint =
  | {
      readonly kind: 'end';
      readonly at: Point<'group'>;
      readonly tile: TileStrands;
      readonly strand: number;
      readonly atStart: boolean;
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

/** A strip that was traced before, in sections. */
export interface StripSections {
  readonly strip: Strip;
  readonly path: Path;
  readonly sections: readonly Section[];
}

export function sectionsOfStrips(
  strips: readonly Strip[],
  tiles: ReadonlyMap<TileId, TileStrands>,
): readonly StripSections[] {
  return strips.map((strip) => {
    const path = pathOf(strip, tiles);
    return { strip, path, sections: sectionsOfPath(path) };
  });
}

/** In the direction of the strip. */
function sectionsOfStep(step: Step): readonly Section[] {
  const { tile, strand } = step;
  const { start, end, vertices, crossings } = strandOf(step);
  const toGroup = (p: Point<'tile'>) => apply(tile.placed.toGroup, p);
  const sections: StripPoint[][] = [];
  let section: StripPoint[] = [
    { kind: 'end', at: toGroup(start.point), tile, strand, atStart: true, end: start },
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
        ? { kind: 'end', at: toGroup(end.point), tile, strand, atStart: false, end }
        : { kind: 'corner', at: toGroup(vertex) },
    );
  });
  sections.push(section);
  return step.reversed ? sections.map((s) => s.toReversed()).reverse() : sections;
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

/** The point where they meet is there once, unless the strip jumps at a non-planar join. */
function goOn(section: Section, next: Section): Section {
  const [end, start] = [defined(section.at(-1), 'end'), defined(next[0], 'start')];
  return [...section, ...(samePlace(end.at, start.at) ? next.slice(1) : next)];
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
  const beyond = (end: StripPoint, before: StripPoint): StripPoint => {
    const along = subtract(end.at, before.at);
    return { kind: 'extension', at: add(end.at, scale(along, (extension * EDGE_UNIT) / norm(along))) };
  };
  const result = [...sections];
  if (extended.end) {
    const section = defined(sections.at(-1), 'last section');
    const end = defined(section.at(-1), 'end');
    result.push([end, beyond(end, defined(section.at(-2), 'point before the end'))]);
  }
  if (extended.start) {
    const section = defined(sections[0], 'first section');
    const end = defined(section[0], 'start');
    result.unshift([beyond(end, defined(section[1], 'point after the start')), end]);
  }
  return result;
}
