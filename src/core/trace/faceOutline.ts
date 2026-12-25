import { defined } from '../brand.ts';
import { signedArea } from '../geometry/polygon.ts';
import { intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { cross, distance, dot, subtract } from '../geometry/vector.ts';
import { goneRound } from './clipper.ts';
import type { Face, Faces, Place, Side } from './faces.ts';
import type { StripOutline } from './strip.ts';
import type { Edge, Mark } from './wavefront.ts';

type At = Point<'group'>;

/** A place on the border of what a side has covered, and which of its edges that belongs to. */
interface Step {
  readonly mark: Mark;
  readonly first: number;
  readonly last: number;
}

/** A place on a side where another one touches it. `at` is the position of its step. */
interface Touch {
  readonly side: Side;
  readonly at: number;
}

/** Other points between two steps of a side. */
interface Change {
  readonly from: number;
  readonly to: number;
  readonly points: readonly At[];
}

/** The positions in two lists, one from its end and one from its start, up to which both are the same. */
interface Shared {
  readonly before: number;
  readonly after: number;
}

/**
 * Draws the visible pieces of strips for one width.
 *
 * Each side of a strip has covered a part of the face beside it, up to where it met others. Over a crossing, the border of the
 * strip on top runs straight from the corner of one face to that of the next one.
 */
export class FaceOutliner {
  readonly #faces: Faces;
  readonly #width: number;
  readonly #steps = new Map<Side, readonly Step[]>();
  readonly #corners = new Map<Side, Shared>();
  readonly #seen = new Map<Side, readonly At[]>();
  readonly #borders = new Map<Side, readonly At[]>();
  readonly #touched = new Set<Face>();

  constructor(faces: Faces, halfWidth: number) {
    this.#faces = faces;
    this.#width = halfWidth;
  }

  /** null if the faces beside it say nothing about it. `sections` are those of the piece, in order. */
  outline(strip: number, sections: readonly number[]): StripOutline | null {
    const parts = sections.map((section) => this.#faces.sides[strip]?.[section] ?? []);
    const sides = parts.flat();
    if (parts.some(({ length }) => length === 0)) return null;
    if (!sides.every((side) => this.#isClear(side) && this.#isClear(side.twin))) return null;
    // Other strips can lie on top of a piece where it crosses nothing.
    const runs: Side[][] = [[]];
    for (const side of sides) {
      runs.at(-1)?.push(side);
      if (side !== sides.at(-1) && isAcross(side.to) && !side.isOver) runs.push([]);
    }
    return runs.flatMap((run) => this.#around(run));
  }

  #around(sides: readonly Side[]): StripOutline {
    const first = defined(sides[0], 'side');
    if (first.after === first && first.end === null && !isAcross(first.to)) {
      // A loop that crosses nothing has an outline on each side.
      return [first, first.twin]
        .map((side) => cleaned(this.#seenOf(side)))
        .filter(({ length }) => length > 0);
    }
    // A side that goes round an end is its own twin, and there only once.
    const around = [...new Set([...sides, ...sides.map(({ twin }) => twin).reverse()])];
    const points = around.flatMap((side, i) => {
      const after = defined(around[(i + 1) % around.length], 'side');
      return [...this.#seenOf(side), ...(after === side.twin ? this.#under(side) : this.#over(side))];
    });
    const outline = cleaned(points);
    if (outline.length === 0) return [];
    // Where the strips over both of its ends take the same place, an outline goes round it the wrong way.
    return crossesItself(outline) ? goneRound([outline]) : [outline];
  }

  #isClear({ face, from, to, end }: Side): boolean {
    const isKnown = (place: Place | null) => place?.kind !== 'unclear';
    return (
      isKnown(from) && isKnown(to) && isKnown(end) && !face.isFlat && face.wavefront.reaches(this.#width)
    );
  }

  /** The end of a strip that arrives at a crossing under another one: the border of that one, from right to left. */
  #under(side: Side): readonly At[] {
    return isAcross(side.to) ? this.#over(side.twin.before).toReversed() : [];
  }

  /** What is between the corners before and after a crossing on the border of the strip on top. */
  #over(side: Side): readonly At[] {
    // The strip on top needs it, and the one below as well.
    const known = this.#borders.get(side);
    if (known) return known;
    const next = this.#acrossFrom(side);
    const from = defined(this.#stepsOf(side)[this.#cornerAfter(side).before], 'corner');
    const to = defined(this.#stepsOf(next)[this.#cornerAfter(next.before).after], 'corner');
    const before = { mark: from.mark, width: this.#widthOf(side, from), edges: side.edges.slice(from.last) };
    const after = { mark: to.mark, width: this.#widthOf(next, to), edges: next.edges.slice(0, to.first + 1) };
    const border = [from.mark, ...bendsBetween(before, [], after), to.mark];
    // Neither of the two strips goes past where another one has stopped it.
    const kept = [side, next.before]
      .reduce<readonly At[]>((left, one) => keptWithin(left, this.#beyond(one)), border)
      .slice(1, -1);
    this.#borders.set(side, kept);
    return kept;
  }

  /** Where a side and the one after it have ended, without the way from their crossing to their corner. */
  #beyond(side: Side): Limit {
    const { before, after } = this.#cornerAfter(side);
    const partsOf = (steps: readonly Step[]): readonly Part[] =>
      steps.slice(1).flatMap(({ mark: to }, i) => {
        const { mark: from } = defined(steps[i], 'step');
        const isFinal = from.width < this.#width || to.width < this.#width;
        return distance(from, to) < SAME ? [] : [{ from, to, isFinal }];
      });
    // At its other end, each of the two has a border with one more strip. If that is again the same two, it limits neither.
    const { before: last, after: next } = side;
    const first = last.strip === next.strip ? this.#cornerAfter(last).after : 0;
    const end = next.after.strip === side.strip ? this.#cornerAfter(next).before + 1 : undefined;
    const arriving = partsOf(this.#stepsOf(side).slice(Math.min(first, before), before + 1));
    const leaving = partsOf(this.#stepsOf(next).slice(after, end));
    const { mark } = defined(this.#stepsOf(side)[before], 'corner');
    return { parts: [...arriving, ...leaving], corner: arriving.length, at: mark };
  }

  /** How wide a strip is at its bends beside a corner. Nothing stops its loose end from growing over the strip below. */
  #widthOf({ end }: Side, { mark }: Step): number {
    return end ? this.#width : mark.width;
  }

  /** The same side of the strip behind the next crossing. */
  #acrossFrom({ to, after }: Side): Side {
    return isAcross(to) ? after.twin.after : after;
  }

  /** What a side has covered ends here, between the corners at its two crossings. */
  #seenOf(side: Side): readonly At[] {
    this.#findTouches(side.face);
    const known = this.#seen.get(side);
    if (known) return known;
    const { start, end } = this.#spanOf(side);
    const points = this.#stepsOf(side)
      .slice(start, end + 1)
      .map(({ mark }) => mark);
    this.#seen.set(side, points);
    return points;
  }

  #spanOf(side: Side): { readonly start: number; readonly end: number } {
    const start = this.#cornerAfter(side.before).after;
    return { start, end: Math.max(start, this.#cornerAfter(side).before) };
  }

  /** From one end of a side to the other, with the way to each corner. */
  #stepsOf(side: Side): readonly Step[] {
    const known = this.#steps.get(side);
    if (known) return known;
    let steps: readonly Step[] = [];
    side.edges.forEach((edge, i) => {
      const own = side.face.wavefront.pathOf(edge, this.#width).map((mark) => ({ mark, first: i, last: i }));
      if (i === 0) {
        steps = own;
        return;
      }
      const { before, after } = sharedBy(steps, own, false);
      const [a, b] = [defined(steps[before], 'step'), defined(own[after], 'step')];
      steps = [...steps.slice(0, before), { ...a, last: b.last }, ...own.slice(after + 1)];
    });
    this.#steps.set(side, steps);
    return steps;
  }

  /** Where a side and the one after it part. */
  #cornerAfter(side: Side): Shared {
    const known = this.#corners.get(side);
    if (known) return known;
    const steps = this.#stepsOf(side);
    // Around a strip that crosses nothing there is no corner.
    const isAlone = side.after === side && !isAcross(side.to);
    const shared = isAlone
      ? { before: steps.length - 1, after: 0 }
      : sharedBy(steps, this.#stepsOf(side.after), true);
    this.#corners.set(side, shared);
    return shared;
  }

  /** Where the bends of two strips touch without crossing, one strip is on top of the other, as at a crossing. */
  #findTouches(face: Face): void {
    if (this.#touched.has(face)) return;
    this.#touched.add(face);
    const places = new Map<Mark, Touch[]>();
    for (const side of face.rings.flat()) {
      if (side.edges.length < 2) continue;
      const { start, end } = this.#spanOf(side);
      this.#stepsOf(side).forEach(({ mark }, at) => {
        if (mark.width > 0.01 || at <= start || at >= end) return;
        const others = places.get(mark);
        if (others) others.push({ side, at });
        else places.set(mark, [{ side, at }]);
      });
    }
    const changes = new Map<Side, Change[]>();
    for (const [one, other, ...more] of places.values()) {
      if (!one || !other || more.length > 0) continue;
      const isLater = one.side.strip - other.side.strip || one.side.section - other.side.section;
      const [above, below] = isLater > 0 ? [one, other] : [other, one];
      const change = this.#layOver(above, below);
      for (const [side, own] of [
        [above.side, change.above],
        [below.side, change.below],
      ] as const) {
        const others = changes.get(side);
        if (others) others.push(own);
        else changes.set(side, [own]);
      }
    }
    for (const [side, all] of changes) this.#seen.set(side, this.#changed(side, all));
  }

  /** How two sides change where one bend lies over the other. */
  #layOver(above: Touch, below: Touch): { readonly above: Change; readonly below: Change } {
    const [mine, theirs] = [this.#stepsOf(above.side), this.#stepsOf(below.side)];
    const [own, its] = [this.#spanOf(above.side), this.#spanOf(below.side)];
    // From the place where they touch, both have the same border for a while, in either direction.
    const isShared = (by: number) =>
      mine[above.at + by]?.mark === theirs[below.at - by]?.mark &&
      above.at + by >= own.start &&
      above.at + by <= own.end &&
      below.at - by >= its.start &&
      below.at - by <= its.end;
    let [back, on] = [0, 0];
    while (isShared(-back - 1)) back += 1;
    while (isShared(on + 1)) on += 1;
    const [from, to] = [defined(mine[above.at - back], 'corner'), defined(mine[above.at + on], 'corner')];
    const points = bendsBetween(
      { mark: from.mark, width: from.mark.width, edges: [] },
      above.side.edges.slice(from.last, to.first + 1),
      { mark: to.mark, width: to.mark.width, edges: [] },
    );
    return {
      above: { from: above.at - back, to: above.at + on, points },
      below: { from: below.at - on, to: below.at + back, points: points.toReversed() },
    };
  }

  #changed(side: Side, changes: readonly Change[]): readonly At[] {
    const { start, end } = this.#spanOf(side);
    const marks = this.#stepsOf(side).map(({ mark }) => mark);
    const points: At[] = [];
    let at = start;
    for (const change of changes.toSorted((a, b) => a.from - b.from)) {
      points.push(...marks.slice(at, change.from + 1), ...change.points);
      at = Math.max(at, change.to);
    }
    return [...points, ...marks.slice(at, end + 1)];
  }
}

/**
 * `isCorner` stops where the way is the widest: two strips that cross twice in a row share all of the way from one crossing to
 * the other one.
 */
function sharedBy(one: readonly Step[], other: readonly Step[], isCorner: boolean): Shared {
  let [before, after] = [one.length - 1, 0];
  let widest = { before, after, width: one[before]?.mark.width ?? 0 };
  while (before > 0 && after < other.length - 1 && one[before - 1]?.mark === other[after + 1]?.mark) {
    before -= 1;
    after += 1;
    const width = one[before]?.mark.width ?? 0;
    if (width > widest.width + 1e-6) widest = { before, after, width };
    else if (isCorner && width < widest.width - 1e-6) break;
  }
  return isCorner ? widest : { before, after };
}

/** A corner on the border of a strip, between two of its edges. */
interface Bend {
  readonly before: Edge;
  readonly after: Edge;
  readonly width: number;
  readonly at: At;
}

/** A corner of a face, and the edges of one strip that lead from there to a crossing or from the crossing to there. */
interface CornerSide {
  readonly mark: Mark;
  /** The half width of the strip at its bends there. */
  readonly width: number;
  readonly edges: readonly Edge[];
}

/**
 * The corners of a strip on its way over another one, between the corners of two faces. A bend beside one of these faces has its
 * width. One in the middle is in between.
 */
function bendsBetween(start: CornerSide, middle: readonly Edge[], end: CornerSide): readonly At[] {
  const [from, to] = [start.mark, end.mark];
  const edges = [...start.edges, ...middle, ...end.edges];
  const widthAt = (bend: number, { to: at }: Edge): number => {
    if (bend < start.edges.length) return start.width;
    if (bend > start.edges.length + middle.length) return end.width;
    const [near, far] = [distance(at, from), distance(at, to)];
    return start.width + (end.width - start.width) * (near + far > 0 ? near / (near + far) : 0.5);
  };
  let bends = edges.slice(1).flatMap((after, i): readonly Bend[] => {
    const before = defined(edges[i], 'edge');
    if (isStraight(before, after)) return [];
    const width = widthAt(i + 1, before);
    return [{ before, after, width, at: meetingOf(before, after, width) }];
  });
  for (;;) {
    // On the inner side of its bends, a short edge gets shorter until nothing of it is left.
    const gone = bends.findIndex((next, i) => {
      const last = bends[i - 1];
      return last?.after === next.before && dot(subtract(next.at, last.at), next.before.along) < -1e-6;
    });
    const [last, next] = [bends[gone - 1], bends[gone]];
    if (!last || !next) return bends.map(({ at }) => at);
    bends = bends.toSpliced(gone - 1, 2, ...joinedBend(last, next));
  }
}

/** How far two strips that cross have come in one face. What is past it is not theirs. */
interface Limit {
  readonly parts: readonly Part[];
  /** Their corner, and the position of the part that begins there. */
  readonly at: At;
  readonly corner: number;
}

interface Part {
  readonly from: At;
  readonly to: At;
  /** They have met another strip there. If not, they still move on when they get wider. */
  readonly isFinal: boolean;
}

/** Where a line goes through a limit. */
interface Passing {
  /** The position of the segment before it, and how far along it. */
  readonly on: number;
  readonly t: number;
  readonly at: At;
  /** The position of the part of the limit. */
  readonly by: number;
  /** It goes past the limit there. If not, it comes back. */
  readonly leaves: boolean;
  readonly isFinal: boolean;
}

/**
 * A line that begins or ends at the corner of a limit, without the parts past it that another strip has. There it follows the
 * limit.
 */
function keptWithin(line: readonly At[], { parts, corner, at: start }: Limit): readonly At[] {
  const passings: Passing[] = [];
  const begins = line[0] === start;
  const own = begins ? line[1] : line.at(-1) === start ? line.at(-2) : undefined;
  const [arriving, leaving] = [parts[corner - 1], parts[corner]];
  if (own && isPast(own, arriving?.from, start, leaving?.to)) {
    const isFinal = arriving?.isFinal === true || leaving?.isFinal === true;
    const [on, t] = begins ? [0, 0] : [line.length - 2, 1];
    passings.push({ on, t, at: start, by: corner, leaves: begins, isFinal });
  }
  line.slice(1).forEach((to, on) => {
    const from = defined(line[on], 'point');
    const way = subtract(to, from);
    parts.forEach(({ from: first, to: last, isFinal }, by) => {
      const along = subtract(last, first);
      const turned = cross(way, along);
      if (Math.abs(turned) < 1e-9) return;
      const t = cross(subtract(first, from), along) / turned;
      const u = cross(subtract(first, from), way) / turned;
      if (t < 0 || t > 1 || u < 0 || u >= 1) return;
      const at = { x: from.x + way.x * t, y: from.y + way.y * t };
      if (distance(at, start) >= SAME) passings.push({ on, t, at, by, leaves: turned < 0, isFinal });
    });
  });
  passings.sort((a, b) => a.on - b.on || a.t - b.t);
  const kept: At[] = [];
  let next = 0;
  passings.forEach((back, i) => {
    const out = passings[i - 1];
    if (!out?.leaves || back.leaves || !(out.isFinal || back.isFinal)) return;
    const [first, last] = [Math.min(out.by, back.by), Math.max(out.by, back.by)];
    const between = parts.slice(first + 1, last + 1).map(({ from }) => from);
    const along = out.by <= back.by ? between : between.reverse();
    kept.push(...line.slice(next, out.on + 1), out.at, ...along, back.at);
    next = back.on + 1;
  });
  return [...kept, ...line.slice(next)];
}

/** Whether a point is past a corner of a limit. */
function isPast(point: At, before: At | undefined, corner: At, after: At | undefined): boolean {
  const way = subtract(point, corner);
  const [arriving, leaving] = [before && subtract(corner, before), after && subtract(after, corner)];
  const [one, other] = [arriving, leaving].map((along) => along && cross(along, way) > 1e-9);
  if (!arriving || !leaving) return one ?? other ?? false;
  return cross(arriving, leaving) > 0 ? one === true && other === true : one === true || other === true;
}

/** One bend in place of two, if the edges around them meet there. */
function joinedBend({ before, width: one }: Bend, { after, width: other }: Bend): readonly Bend[] {
  const width = (one + other) / 2;
  const at = meetingOf(before, after, width);
  const isBeside = ({ from, to, along }: Edge) =>
    dot(along, subtract(at, from)) >= 0 && dot(along, subtract(to, at)) >= 0;
  return isBeside(before) && isBeside(after) ? [{ before, after, width, at }] : [];
}

const isStraight = (a: Edge | undefined, b: Edge | undefined): boolean =>
  !a || !b || (Math.abs(cross(a.along, b.along)) < 1e-6 && dot(a.along, b.along) > 0);

/** Where the borders along two edges meet at a width. */
function meetingOf(a: Edge, b: Edge, width: number): At {
  const [n, m] = [
    { x: -a.along.y, y: a.along.x },
    { x: -b.along.y, y: b.along.x },
  ];
  const turned = cross(n, m);
  const [p, q] = [dot(n, a.from) + (a.moves ? width : 0), dot(m, b.from) + (b.moves ? width : 0)];
  if (Math.abs(turned) < 1e-9) return { x: a.to.x + n.x * width, y: a.to.y + n.y * width };
  return { x: (p * m.y - q * n.y) / turned, y: (q * n.x - p * m.x) / turned };
}

const isAcross = ({ kind }: Place): boolean => kind === 'crossing' || kind === 'overlap';

/** px². What is smaller can't be seen, but its outline can. */
const SMALLEST = 0.01;
/** px */
const SAME = 1e-3;

/**
 * The other way round, so that an outline is positive and a hole in it negative, and without points that add nothing. No points
 * if nothing is left.
 */
function cleaned(points: readonly At[]): readonly At[] {
  let left: readonly At[] = points.map(({ x, y }) => ({ x, y })).reverse();
  for (;;) {
    const apart = left.filter((at, i) => distance(defined(left.at(i - 1), 'point'), at) >= SAME);
    const kept = apart.filter((at, i) => !isOnTheWay(at, apart.at(i - 1), apart[(i + 1) % apart.length]));
    if (kept.length < 3) return [];
    if (kept.length === left.length) break;
    left = kept;
  }
  return Math.abs(signedArea(left)) > SMALLEST ? left : [];
}

function crossesItself(outline: readonly At[]): boolean {
  const lines = outline.map(
    (from, i) => [from, defined(outline[(i + 1) % outline.length], 'point')] as const,
  );
  return lines.some((line, i) =>
    lines.slice(i + 2, i === 0 ? -1 : undefined).some((other) => intersect(line, other)?.kind === 'crossing'),
  );
}

/** On a straight line between two points, or at the far end of a way there and back. */
function isOnTheWay(at: At, before: At | undefined, after: At | undefined): boolean {
  if (!before || !after) return false;
  const way = subtract(after, before);
  const long = Math.hypot(way.x, way.y);
  return long < SAME || Math.abs(cross(way, subtract(at, before))) / long < SAME / 10;
}
