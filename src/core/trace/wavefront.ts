import { defined } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { cross, dot } from '../geometry/vector.ts';

type At = Point<'group'>;

/** A straight part of the border of a face. It moves inwards at 1 px for each px of half a strip width, or stays. */
export interface Edge {
  /** Of length 1. The face is on the side to which x turns to get to y. */
  readonly along: At;
  readonly from: Mark;
  readonly to: Mark;
  /** The end of a strip stays where it is, however wide the strip is. */
  readonly moves: boolean;
}

/** A place, and the half width at which borders have got there. The same object wherever borders share it. */
export interface Mark {
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

/** px. No gap is as wide as this. */
const FARTHEST = 1e5;

/** Two borders in a row meet here, and move along together. */
class Corner {
  readonly from: Mark;
  readonly before: Edge;
  readonly after: Edge;
  readonly speed: At;
  /** It points into the face, so it can run into a border. */
  readonly isTip: boolean;
  /** What it could run into, earliest first. */
  hits: readonly Hit[] = [];
  #last: Mark;

  constructor(from: Mark, before: Edge, after: Edge) {
    this.from = from;
    this.before = before;
    this.after = after;
    this.#last = from;
    this.speed = speedBetween(before, after);
    this.isTip = cross(before.along, after.along) < -PARALLEL;
  }

  at(width: number): Mark {
    if (width === this.from.width) return this.from;
    if (this.#last.width !== width) this.#last = { ...this.place(width), width };
    return this.#last;
  }
  place(width: number): At {
    const by = width - this.from.width;
    return { x: this.from.x + this.speed.x * by, y: this.from.y + this.speed.y * by };
  }
}

interface Hit {
  readonly width: number;
  readonly on: MovingEdge;
  /** It has missed all borders of the edge, as they were after that many changes. */
  missedAt: number;
}

/** An edge, and what of it still moves. */
interface MovingEdge {
  readonly edge: Edge;
  readonly borders: Set<Border>;
  changes: number;
}

/** What is left of an edge between two corners. */
class Border {
  readonly edge: Edge;
  readonly start: Corner;
  readonly end: Corner;
  /** When its corners meet. */
  readonly closes: number;
  before: Border = this;
  after: Border = this;
  /** What it has become, from its start to its end. null while it moves. */
  became: { readonly width: number; readonly parts: readonly (Mark | Border)[] } | null = null;

  constructor(edge: Edge, start: Corner, end: Corner, now: number) {
    this.edge = edge;
    this.start = start;
    this.end = end;
    const long = dot(edge.along, end.place(now)) - dot(edge.along, start.place(now));
    const grows = dot(edge.along, end.speed) - dot(edge.along, start.speed);
    this.closes = grows < -1e-9 ? now + Math.max(0, long) / -grows : Number.POSITIVE_INFINITY;
  }
}

/** Sine. With less between them, two borders are parallel. */
const PARALLEL = 1e-6;
/** px. What is this close is in one place. Places in rounded files are up to 0.0024 px off. */
const NEAR = 0.005;

/** px towards the face, across an edge. */
const inwards = ({ along }: Edge): At => ({ x: -along.y, y: along.x });
const paceOf = ({ moves }: Edge): number => (moves ? 1 : 0);

function speedBetween(a: Edge, b: Edge): At {
  const [n, m] = [inwards(a), inwards(b)];
  const turned = cross(n, m);
  if (Math.abs(turned) < PARALLEL) {
    // Two that face each other have met, and stay.
    return dot(n, m) > 0 ? { x: n.x * paceOf(a), y: n.y * paceOf(a) } : { x: 0, y: 0 };
  }
  const [p, q] = [paceOf(a), paceOf(b)];
  return { x: (p * m.y - q * n.y) / turned, y: (q * n.x - p * m.x) / turned };
}

/**
 * How the white area of a face between strips shrinks while the strips get wider. Its borders move inwards. Where two have met,
 * they stay for good, and the rest goes on without that place.
 *
 * It is worked out as far as someone asks for. What comes out for a width doesn't depend on what was asked for before.
 */
export class Wavefront {
  readonly #edges: readonly Edge[];
  /** What each edge has been at first. */
  readonly #first = new Map<Edge, Border>();
  readonly #moving = new Set<Border>();
  readonly #byEdge: ReadonlyMap<Edge, MovingEdge>;
  #now = 0;
  #lastChange = 0;
  /** Corners know what they run into up to here. */
  #horizon = 8;
  /** What it has fallen into stays apart. Several rings can still become one. */
  readonly #hasOneRing: boolean;
  /** Something didn't work out from here on. */
  #fails = Number.POSITIVE_INFINITY;

  /** Each ring is a closed border of the face, in order. */
  constructor(rings: readonly (readonly Edge[])[]) {
    this.#edges = rings.flat();
    this.#hasOneRing = rings.length === 1;
    this.#byEdge = new Map(this.#edges.map((edge) => [edge, { edge, borders: new Set(), changes: 0 }]));
    for (const ring of rings) {
      const corners = ring.map((edge, i) => new Corner(edge.from, ring.at(i - 1) ?? edge, edge));
      const borders = ring.map((edge, i) =>
        this.#start(edge, defined(corners[i], 'corner'), defined(corners[(i + 1) % ring.length], 'corner')),
      );
      borders.forEach((border, i) => {
        link(border, defined(borders[(i + 1) % borders.length], 'border'));
        this.#first.set(border.edge, border);
      });
      for (const corner of corners) this.#look(corner);
    }
  }

  /** Whether it can be worked out for strips of this half width. */
  reaches(width: number): boolean {
    if (this.#fails <= width) return false;
    if (width > this.#horizon) {
      while (width > this.#horizon) this.#horizon *= 2;
      for (const { start } of this.#moving) this.#look(start);
    }
    for (let left = 60 * this.#edges.length + 60; ; left -= 1) {
      const next = this.#next();
      if (!next || next.width > width) break;
      this.#now = Math.max(this.#now, next.width);
      if (left <= 0) {
        this.#fails = this.#now;
        return false;
      }
      if (next.tip) this.#split(next.border, next.tip);
      else this.#close(next.border);
    }
    this.#now = Math.max(this.#now, width);
    return true;
  }

  /** The half width at which nothing white is left, for a face that has an end on all sides. null if it can't be worked out. */
  closesAt(): number | null {
    for (let width = this.#horizon; this.#moving.size > 0; width *= 2) {
      if (width > FARTHEST || !this.reaches(width)) return null;
    }
    return this.#lastChange;
  }

  /** Where the area that an edge has covered ends, from the start of the edge to its end. */
  pathOf(edge: Edge, width: number): readonly Mark[] {
    const path: Mark[] = [edge.from];
    const add = (mark: Mark) => {
      if (path.at(-1) !== mark) path.push(mark);
    };
    const follow = (border: Border) => {
      if (!border.became || width < border.became.width) {
        add(border.start.at(width));
        add(border.end.at(width));
        return;
      }
      for (const part of border.became.parts) {
        if (part instanceof Border) follow(part);
        else add(part);
      }
    };
    const first = this.#first.get(edge);
    if (first) follow(first);
    add(edge.to);
    return path;
  }

  #start(edge: Edge, start: Corner, end: Corner): Border {
    const border = new Border(edge, start, end, this.#now);
    this.#moving.add(border);
    this.#movingOf(edge).borders.add(border);
    return border;
  }

  #stop(border: Border, parts: readonly (Mark | Border)[]): void {
    border.became = { width: this.#now, parts };
    this.#lastChange = this.#now;
    this.#moving.delete(border);
    this.#movingOf(border.edge).borders.delete(border);
  }

  /** Something about it is going to change. */
  #movingOf(edge: Edge): MovingEdge {
    const on = defined(this.#byEdge.get(edge), 'edge');
    on.changes += 1;
    return on;
  }

  /** Finds what a corner can run into. */
  #look(corner: Corner): void {
    if (!corner.isTip) return;
    const { from, speed } = corner;
    const hits: Hit[] = [];
    for (const on of this.#byEdge.values()) {
      const { edge } = on;
      if (edge === corner.before || edge === corner.after) continue;
      const n = inwards(edge);
      const closing = paceOf(edge) - dot(n, speed);
      if (closing < 1e-9) continue;
      const away = dot(n, from) - dot(n, edge.from) - paceOf(edge) * from.width;
      if (away < -NEAR) continue;
      const width = from.width + Math.max(0, away) / closing;
      if (width <= this.#horizon) hits.push({ width, on, missedAt: -1 });
    }
    corner.hits = hits.sort((a, b) => a.width - b.width);
  }

  /** What happens next: a border closes, or a tip runs into one. */
  #next(): { readonly width: number; readonly border: Border; readonly tip: Border | null } | null {
    let first: { width: number; border: Border; tip: Border | null } | null = null;
    for (const border of this.#moving) {
      if (!first || border.closes < first.width) first = { width: border.closes, border, tip: null };
    }
    for (const tip of this.#moving) {
      for (const hit of tip.start.hits) {
        const { width, on } = hit;
        // One that closes at the same time comes first.
        if (first && width > first.width - 1e-9) break;
        if (width < this.#now - 1e-6 || hit.missedAt === on.changes) continue;
        const border = this.#borderAt(tip, on, width);
        if (!border) {
          hit.missedAt = on.changes;
          continue;
        }
        first = { width, border, tip };
        break;
      }
    }
    return first && Number.isFinite(first.width) ? first : null;
  }

  /** The part of an edge that a tip runs into. */
  #borderAt(tip: Border, { edge, borders }: MovingEdge, width: number): Border | undefined {
    const { before, start: corner } = tip;
    const at = dot(edge.along, corner.place(width));
    const reaches = ({ start, end }: Border) =>
      at >= dot(edge.along, start.place(width)) - NEAR && at <= dot(edge.along, end.place(width)) + NEAR;
    // Where a tip begins, others can begin as well, such as the ends of strips. It meets one of them there if both fit together,
    // unless they have just parted.
    const meetsAtOnce = (border: Border) => {
      const { start, end } = border;
      if (start.from === corner.from || end.from === corner.from) return false;
      if (!this.#isAt(start, corner)) return !this.#isAt(end, corner);
      return border !== before && border.before !== tip && this.#fitTogether(border, tip);
    };
    const isAtOnce = width - corner.from.width < 1e-6;
    for (const border of borders) {
      if (!reaches(border) || (isAtOnce && !meetsAtOnce(border))) continue;
      if (!this.#hasOneRing || ringOf(tip).includes(border)) return border;
    }
    return undefined;
  }

  /** Whether two corners are in one place now. */
  #isAt(one: Corner, other: Corner): boolean {
    const [a, b] = [one.place(this.#now), other.place(this.#now)];
    return Math.hypot(a.x - b.x, a.y - b.y) < 2 * NEAR;
  }

  /** Whether the corners at the start of two borders can swap the borders before them. */
  #fitTogether(one: Border, other: Border): boolean {
    return this.#fits(one.before, other) && this.#fits(other.before, one);
  }

  /** Both ends of a border meet. */
  #close(border: Border): void {
    const { before, after } = border;
    if (before === after || before === border) {
      this.#finish(border);
      return;
    }
    const mark = border.start.at(this.#now);
    this.#stop(border, [mark]);
    this.#tidy(this.#connect(before, after, [mark], [mark]));
  }

  /** Nothing is left inside of a ring. */
  #finish(border: Border): void {
    for (const one of ringOf(border)) {
      this.#stop(one, [one.start.at(this.#now), one.end.at(this.#now)]);
    }
  }

  /** Whether all corners of a ring are in one place. Because of rounding, it can have passed that already, and would grow again. */
  #isClosed(border: Border): boolean {
    const at = border.start.at(this.#now);
    for (let next = border.after; next !== border; next = next.after) {
      const other = next.start.at(this.#now);
      if (Math.hypot(at.x - other.x, at.y - other.y) > 2 * NEAR) return false;
    }
    return true;
  }

  /** A tip runs into a border. That divides what is left of the face, or makes one ring of two. */
  #split(border: Border, tip: Border): void {
    const { before, start: corner } = tip;
    const mark = corner.at(this.#now);
    let [one, other] = [border, border];
    const canStart = this.#isAt(border.start, corner) && border.before !== tip;
    const canEnd = this.#isAt(border.end, corner) && border.after !== before;
    // Where the border is only a point yet, both are possible.
    if (canStart && (!canEnd || this.#fitTogether(border, tip))) {
      one = border.before;
    } else if (canEnd) {
      other = border.after;
    } else {
      const middle = new Corner(mark, border.edge, border.edge);
      one = this.#start(border.edge, border.start, middle);
      other = this.#start(border.edge, middle, border.end);
      if (border.before === border) {
        link(other, one);
      } else {
        link(border.before, one);
        link(other, border.after);
      }
      link(one, other);
      this.#stop(border, [one, mark, other]);
    }
    const first = this.#connect(before, other, [mark], [mark]);
    const second = this.#connect(one, tip, [mark], [mark]);
    this.#tidy(first);
    if (!second.became) this.#tidy(second);
  }

  /** Whether two borders still reach a common corner a moment later. */
  #fits(before: Border, after: Border): boolean {
    const later = this.#now + NEAR;
    const at = new Corner(after.start.at(this.#now), before.edge, after.edge).place(later);
    const [a, b] = [before.edge.along, after.edge.along];
    return (
      dot(a, at) <= dot(a, before.end.place(later)) + 1e-7 &&
      dot(b, at) >= dot(b, after.start.place(later)) - 1e-7
    );
  }

  /**
   * Two borders that weren't next to each other are now. `trail` leads from the place where they meet back to where the first
   * one has ended so far, and `lead` from there to where the second one has begun. Returns what the first one is now.
   */
  #connect(before: Border, after: Border, trail: readonly Mark[], lead: readonly Mark[]): Border {
    const corner = new Corner(defined(trail[0], 'place'), before.edge, after.edge);
    const one = this.#start(before.edge, before.start, corner);
    const other = this.#start(after.edge, corner, after.end);
    if (before.before === after) {
      link(other, one);
    } else {
      link(before.before, one);
      link(other, after.after);
    }
    link(one, other);
    this.#stop(before, [one, ...trail]);
    this.#stop(after, [...lead, other]);
    return one;
  }

  /** Looks after what has just been connected at the end of a border. */
  #tidy(one: Border): void {
    const other = one.after;
    if (other === one || other.after === one || this.#isClosed(one)) this.#finish(one);
    else if (passes(one.edge, other.edge)) this.#pass(other, one);
    else if (passes(other.edge, one.edge)) this.#pass(one, other);
    else this.#look(one.end);
  }

  /** The end of a strip stays, and a border that moves the same way passes it. Then nothing of it is left at once. */
  #pass(slow: Border, fast: Border): void {
    const [start, end] = [slow.start.at(this.#now), slow.end.at(this.#now)];
    const { before, after } = slow;
    this.#stop(slow, [start, end]);
    if (before === after) {
      this.#stop(before, [before.start.at(this.#now), before.end.at(this.#now)]);
      return;
    }
    const isStraightOn = Math.abs(cross(before.edge.along, after.edge.along)) < PARALLEL;
    const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, width: this.#now };
    const meet = isStraightOn ? middle : fast === before ? end : start;
    const trail = meet === start ? [start] : [meet, start];
    const lead = meet === end ? [end] : [meet, end];
    this.#tidy(this.#connect(before, after, trail, lead));
  }
}

const passes = (a: Edge, b: Edge): boolean =>
  a.moves && !b.moves && Math.abs(cross(a.along, b.along)) < PARALLEL && dot(a.along, b.along) > 0;

function ringOf(border: Border): readonly Border[] {
  const ring = [border];
  for (let next = border.after; next !== border; next = next.after) ring.push(next);
  return ring;
}

function link(before: Border, after: Border): void {
  before.after = after;
  after.before = before;
}
