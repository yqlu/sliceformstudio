import { defined } from '../brand.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import { apply, type Point } from '../geometry/space.ts';
import { add, norm, scale, subtract } from '../geometry/vector.ts';
import type { StrandEnd } from '../pattern/strand.ts';
import { entryOf, jointBetween, type Path, type Step, strandOf } from './path.ts';
import type { TileStrands } from './tileStrands.ts';

/** One point on the middle line of a strip. */
export type StripPoint =
  | {
      readonly kind: 'end';
      readonly at: Point<'group'>;
      readonly tile: TileStrands;
      readonly strand: number;
      readonly end: StrandEnd;
    }
  | {
      readonly kind: 'crossing';
      readonly at: Point<'group'>;
      readonly tile: TileStrands;
      readonly strand: number;
      /** The strand it crosses, in the same tile. */
      readonly other: number;
    }
  | { readonly kind: 'corner' | 'extension'; readonly at: Point<'group'> };

/** The part of a strip from one crossing to the next, including both. */
export type Section = readonly StripPoint[];

/** In the direction of the strip. */
function sectionsOfStep(step: Step): readonly Section[] {
  const { tile, strand } = step;
  const { start, end, vertices, crossings } = strandOf(step);
  const toGroup = (p: Point<'tile'>) => apply(tile.placed.toGroup, p);
  const sections: StripPoint[][] = [];
  let section: StripPoint[] = [{ kind: 'end', at: toGroup(start.point), tile, strand, end: start }];
  vertices.slice(1).forEach((vertex, segment) => {
    for (const crossing of crossings.filter((c) => c.segment === segment)) {
      const point: StripPoint = {
        kind: 'crossing',
        at: toGroup(crossing.point),
        tile,
        strand,
        other: crossing.other,
      };
      sections.push([...section, point]);
      section = [point];
    }
    const isLast = segment === vertices.length - 2;
    section.push(
      isLast
        ? { kind: 'end', at: toGroup(end.point), tile, strand, end }
        : { kind: 'corner', at: toGroup(vertex) },
    );
  });
  sections.push(section);
  return step.reversed ? sections.map((s) => s.toReversed()).reverse() : sections;
}

export interface StripSections {
  readonly sections: readonly Section[];
  /**
   * Which section starts at the first crossing after the start of the path. Over and under take turns, so
   * only whether this is even matters.
   */
  readonly firstCrossing: number;
}

/**
 * Cuts a strip up at its crossings.
 *
 * The sections of a closed strip don't begin where its path does. They begin where the second strand of the
 * path does, or at the last crossing before that if the strip crosses nothing there.
 */
export function sectionsOfPath({ steps, closed }: Path): StripSections {
  const first = defined(steps[0], 'first strand');
  if (!closed) return { sections: joinSteps(steps), firstCrossing: entryOf(first).crosses ? 0 : 1 };

  const others = steps.slice(1);
  const sections = joinSteps([...others, first]);
  const count = sections.length;
  /** Sections that start in the first strand of the path, which are at the end of the list. */
  const inFirst =
    strandOf(first).crossings.length + Number(jointBetween(others.at(-1) ?? first, first).crossesOnEntering);
  if (jointBetween(first, others[0] ?? first).crossesOnLeaving) {
    return { sections, firstCrossing: inFirst > 0 ? count - inFirst : 0 };
  }
  if (count === 1) return { sections, firstCrossing: 1 };

  // The strip closes without a crossing, so the last section goes on in the first one.
  if (inFirst >= 2 || (inFirst === 1 && count === 2)) {
    return {
      sections: closeLoop(sections, count - 1, 1),
      firstCrossing: inFirst === 1 ? 0 : count - inFirst,
    };
  }
  // Legacy quirks, which can be seen in the outlines. If no section starts in the first strand, the point at
  // the seam is there twice. If one does, it isn't that one which goes to the front, but the one before it.
  // Then the strip is drawn with a jump, and two crossings in a row are on the same level. To fix both,
  // treat all cases like the one above.
  return inFirst === 0
    ? { sections: closeLoop(sections, count - 1, 0), firstCrossing: 1 }
    : { sections: closeLoop(sections, count - 2, 0), firstCrossing: count - 2 };
}

/** Takes a section out and puts it in front of the first one, which loses its first points. */
function closeLoop(sections: readonly Section[], moved: number, dropped: number): readonly Section[] {
  const [first = [], ...rest] = sections.toSpliced(moved, 1);
  return [[...defined(sections[moved], 'section'), ...first.slice(dropped)], ...rest];
}

function joinSteps(steps: readonly Step[]): readonly Section[] {
  const sections: Section[] = [];
  steps.forEach((step, i) => {
    const own = sectionsOfStep(step);
    const before = steps[i - 1];
    if (!before || jointBetween(before, step).crossesOnEntering) {
      sections.push(...own);
    } else {
      const [start = [], ...rest] = own;
      sections.push([...defined(sections.pop(), 'section before'), ...start.slice(1)], ...rest);
    }
  });
  return sections;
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
