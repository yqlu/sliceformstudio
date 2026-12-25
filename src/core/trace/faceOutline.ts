import { defined } from '../brand.ts';
import { signedArea } from '../geometry/polygon.ts';
import type { Point } from '../geometry/space.ts';
import { cross, distance, dot, subtract } from '../geometry/vector.ts';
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

/** The positions in two lists, one from its end and one from its start, up to which both are the same. */
interface Shared {
  readonly before: number;
  readonly after: number;
}

/** The end of a strip on top of another one that has grown past it. */
interface Buried {
  /** The outline of the end, from one side of the strip to the other. */
  readonly points: readonly At[];
  /** How many of them come before the tip. */
  readonly half: number;
  readonly tip: At;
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
  readonly #touched = new Set<Face>();
  readonly #buried = new Map<Side, Buried | null>();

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
      if (side !== sides.at(-1) && side.to.kind === 'crossing' && !side.isOver) runs.push([]);
    }
    return runs.flatMap((run) => this.#around(run));
  }

  #around(sides: readonly Side[]): StripOutline {
    const first = defined(sides[0], 'side');
    if (first.after === first && first.end === null) {
      // A loop that crosses nothing has an outline on each side.
      return [this.#seenOf(first), this.#seenOf(first.twin)].flatMap(cleaned);
    }
    // A side that goes round an end is its own twin, and there only once.
    const around = [...new Set([...sides, ...sides.map(({ twin }) => twin).reverse()])];
    const points = around.flatMap((side, i) => {
      const buried = this.#buriedAt(side);
      if (buried) return buried.points;
      const after = defined(around[(i + 1) % around.length], 'side');
      if (after === side.twin) return [...this.#seenOf(side), ...this.#under(side)];
      return [...this.#seenOf(side), ...(this.#buriedAt(after) ? [] : this.#over(side))];
    });
    return cleaned(points);
  }

  #isClear({ face, from, to, end }: Side): boolean {
    const isKnown = (place: Place | null) => place?.kind !== 'unclear';
    return isKnown(from) && isKnown(to) && isKnown(end) && face.wavefront.reaches(this.#width);
  }

  /** The end of a strip that arrives at a crossing under another one: the border of that one, from right to left. */
  #under(side: Side): readonly At[] {
    if (side.after === side || side.to.kind !== 'crossing') return [];
    const above = side.twin.before;
    const [goesOn, comesFrom] = [this.#buriedAt(side.after), this.#buriedAt(above)];
    if (goesOn) return [goesOn.tip, ...goesOn.points.slice(0, goesOn.half).toReversed()];
    if (comesFrom) return [...comesFrom.points.slice(comesFrom.half).toReversed(), comesFrom.tip];
    return this.#over(above).toReversed();
  }

  /** What is between the corners before and after a crossing on the border of the strip on top. */
  #over(side: Side): readonly At[] {
    const next = this.#acrossFrom(side);
    const from = defined(this.#stepsOf(side)[this.#cornerAfter(side).before], 'corner');
    const to = defined(this.#stepsOf(next)[this.#cornerAfter(next.before).after], 'corner');
    return bendsBetween(
      [...side.edges.slice(from.last), ...next.edges.slice(0, to.first + 1)],
      from.mark,
      to.mark,
    );
  }

  /** The same side of the strip behind the next crossing. */
  #acrossFrom({ to, after }: Side): Side {
    return to.kind === 'crossing' ? after.twin.after : after;
  }

  /** For the end of a strip on top of another one. null while any of it can be seen beside that. */
  #buriedAt(side: Side): Buried | null {
    if (!side.end) return null;
    const known = this.#buried.get(side);
    if (known !== undefined) return known;
    const found = this.#findBuried(side, side.end);
    this.#buried.set(side, found);
    return found;
  }

  #findBuried(side: Side, { at: tip }: Place): Buried | null {
    if (side.from.kind !== 'crossing' || !side.isOver) return null;
    const { before: below, after: beyond } = side;
    const passed = this.#stepsOf(below)[this.#cornerAfter(below).before - 1]?.mark;
    if (!passed || passed !== this.#stepsOf(beyond)[this.#cornerAfter(side).after + 1]?.mark) return null;
    const [before, after] = [below.twin.before, this.#acrossFrom(side)];
    const start = defined(this.#stepsOf(before)[this.#cornerAfter(before).before], 'corner');
    const end = defined(this.#stepsOf(after)[this.#cornerAfter(after.before).after], 'corner');
    const points = bendsBetween(
      [...before.edges.slice(start.last), ...side.edges, ...after.edges.slice(0, end.first + 1)],
      start.mark,
      end.mark,
    );
    // The end is as wide on both sides of its tip.
    const nearest = points.map((point, i) => ({ i, away: distance(point, tip) }));
    const two = nearest.sort((a, b) => a.away - b.away).slice(0, 2);
    return { points, half: Math.max(...two.map(({ i }) => i), 0), tip };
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
    const start = this.#cornerAfter(side.before).after + (this.#buriedAt(side.before) ? 1 : 0);
    const end = this.#cornerAfter(side).before - (this.#buriedAt(side.after) ? 1 : 0);
    return { start, end: Math.max(start, end) };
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
    const shared =
      side.after === side
        ? { before: 0, after: 0 }
        : sharedBy(this.#stepsOf(side), this.#stepsOf(side.after), true);
    this.#corners.set(side, shared);
    return shared;
  }

  /** Where the bends of two strips touch without crossing, one strip is on top of the other, as at a crossing. */
  #findTouches(face: Face): void {
    if (this.#touched.has(face)) return;
    this.#touched.add(face);
    const places = new Map<Mark, { readonly side: Side; readonly at: number }[]>();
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
    const changes = new Map<Side, { from: number; to: number; points: readonly At[] }[]>();
    for (const [one, other, ...more] of places.values()) {
      if (!one || !other || more.length > 0) continue;
      const isLater = one.side.strip - other.side.strip || one.side.section - other.side.section;
      const [above, below] = isLater > 0 ? [one, other] : [other, one];
      const [mine, theirs] = [this.#stepsOf(above.side), this.#stepsOf(below.side)];
      const [own, its] = [this.#spanOf(above.side), this.#spanOf(below.side)];
      let [back, on] = [0, 0];
      const isShared = (by: number) => mine[above.at + by]?.mark === theirs[below.at - by]?.mark;
      while (isShared(-back - 1) && above.at - back - 1 >= own.start && below.at + back + 1 <= its.end)
        back += 1;
      while (isShared(on + 1) && above.at + on + 1 <= own.end && below.at - on - 1 >= its.start) on += 1;
      const [from, to] = [defined(mine[above.at - back], 'corner'), defined(mine[above.at + on], 'corner')];
      const points = bendsBetween(above.side.edges.slice(from.last, to.first + 1), from.mark, to.mark);
      for (const [{ side, at }, before, after, own] of [
        [above, back, on, points],
        [below, on, back, points.toReversed()],
      ] as const) {
        const all = changes.get(side) ?? [];
        all.push({ from: at - before, to: at + after, points: own });
        changes.set(side, all);
      }
    }
    for (const [side, all] of changes) {
      const { start, end } = this.#spanOf(side);
      const steps = this.#stepsOf(side);
      const points: At[] = [];
      let at = start;
      for (const { from, to, points: own } of all.sort((a, b) => a.from - b.from)) {
        points.push(...steps.slice(at, from + 1).map(({ mark }) => mark), ...own);
        at = Math.max(at, to);
      }
      points.push(...steps.slice(at, end + 1).map(({ mark }) => mark));
      this.#seen.set(side, points);
    }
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
    if (width > widest.width) widest = { before, after, width };
    else if (isCorner && width < widest.width) break;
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

/**
 * The corners of a strip on its way over another one, between the corners of two faces. Both of these can have stopped at
 * another width. Then the corners in between are where they are at a width in between.
 */
function bendsBetween(edges: readonly Edge[], from: Mark, to: Mark): readonly At[] {
  let bends = edges.slice(1).flatMap((after, i): readonly Bend[] => {
    const before = defined(edges[i], 'edge');
    if (isStraight(before, after)) return [];
    const [near, far] = [distance(before.to, from), distance(before.to, to)];
    const width = from.width + (to.width - from.width) * (near + far > 0 ? near / (near + far) : 0.5);
    return [{ before, after, width, at: meetingOf(before, after, width) }];
  });
  for (;;) {
    // On the inner side of its bends, a short edge gets shorter until nothing of it is left.
    const points = [from, ...bends.map(({ at }) => at), to];
    const gone = points.slice(1).findIndex((point, i) => {
      const [last, next] = [bends[i - 1], bends[i]];
      const edge = last?.after ?? next?.before;
      if (!edge || (last && next && last.after !== next.before)) return false;
      return dot(subtract(point, defined(points[i], 'point')), edge.along) < -1e-6;
    });
    if (gone < 0) return bends.map(({ at }) => at);
    const [last, next] = [bends[gone - 1], bends[gone]];
    const joined = last && next ? joinedBend(last, next) : null;
    bends = bends.toSpliced(Math.max(0, gone - 1), last && next ? 2 : 1, ...(joined ? [joined] : []));
  }
}

/** One bend in place of two, if the edges around them meet there. */
function joinedBend({ before, width: one }: Bend, { after, width: other }: Bend): Bend | null {
  const width = (one + other) / 2;
  const at = meetingOf(before, after, width);
  const isBeside = ({ from, to, along }: Edge) =>
    dot(along, subtract(at, from)) >= 0 && dot(along, subtract(to, at)) >= 0;
  return isBeside(before) && isBeside(after) ? { before, after, width, at } : null;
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

/** px². What is smaller can't be seen, but its outline can. */
const SMALLEST = 0.01;
/** px */
const SAME = 1e-3;

/** Without points that add nothing. An empty list if nothing is left. */
function cleaned(points: readonly At[]): StripOutline {
  let left: readonly At[] = points.map(({ x, y }) => ({ x, y }));
  for (;;) {
    const apart = left.filter((at, i) => distance(defined(left.at(i - 1), 'point'), at) >= SAME);
    const kept = apart.filter((at, i) => !isOnTheWay(at, apart.at(i - 1), apart[(i + 1) % apart.length]));
    if (kept.length < 3) return [];
    if (kept.length === left.length) break;
    left = kept;
  }
  const area = signedArea(left);
  if (Math.abs(area) <= SMALLEST) return [];
  return [area > 0 ? left : left.toReversed()];
}

/** On a straight line between two points, or at the far end of a way there and back. */
function isOnTheWay(at: At, before: At | undefined, after: At | undefined): boolean {
  if (!before || !after) return false;
  const way = subtract(after, before);
  const long = Math.hypot(way.x, way.y);
  return long < SAME || Math.abs(cross(way, subtract(at, before))) / long < SAME / 10;
}
