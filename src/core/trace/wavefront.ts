import { defined } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { cross, dot } from '../geometry/vector.ts';
import { BORDER } from '../tolerances.ts';

type At = Point<'group'>;

/** A straight part of the border of a gap. It moves inwards at 1 px for each px of half a strip width. */
export interface Edge {
  /** Of length 1. The gap is on the side to which x turns to get to y. */
  readonly along: At;
  readonly from: Mark;
  readonly to: Mark;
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
  /** Radians, from one border to the next. Towards the gap is positive. */
  readonly turn: number;
  /** What it could run into, earliest first. */
  hits: readonly Hit[] = [];
  #last: Mark;

  constructor(from: Mark, before: Edge, after: Edge, turn = turnBetween(before, after)) {
    this.from = from;
    this.before = before;
    this.after = after;
    this.#last = from;
    this.speed = speedBetween(before, after);
    this.turn = turn;
  }

  /** It points into the gap, so it can run into a border. */
  get isTip(): boolean {
    return this.turn < -BORDER.parallel;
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

/** Two borders in a row between which a tip pushes itself, or the same one twice if it runs into the middle of it. */
type Opening = readonly [Border, Border];

/** Where two borders meet that weren't next to each other, and what was between them. */
interface Meeting {
  readonly from: Mark;
  readonly meet: Mark;
  readonly to: Mark;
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
    const long = this.long(now);
    const grows = dot(edge.along, end.speed) - dot(edge.along, start.speed);
    this.closes = grows < -BORDER.nothing ? now + Math.max(0, long) / -grows : Number.POSITIVE_INFINITY;
  }

  long(width: number): number {
    return dot(this.edge.along, this.end.place(width)) - dot(this.edge.along, this.start.place(width));
  }
}

/** Towards the gap, across an edge. */
export const inwards = ({ along }: Edge): At => ({ x: -along.y, y: along.x });

function turnBetween({ along: a }: Edge, { along: b }: Edge): number {
  const turn = Math.atan2(cross(a, b), dot(a, b));
  // Two that face each other have closed what is between them.
  return turn < BORDER.nearlyParallel - Math.PI ? turn + 2 * Math.PI : turn;
}

function speedBetween(a: Edge, b: Edge): At {
  const [n, m] = [inwards(a), inwards(b)];
  const turned = cross(n, m);
  if (Math.abs(turned) < BORDER.parallel) return dot(n, m) > 0 ? n : { x: 0, y: 0 };
  return { x: (m.y - n.y) / turned, y: (n.x - m.x) / turned };
}

/**
 * How the white area of a gap between strips shrinks while the strips get wider. Its borders move inwards. Where two have met,
 * they stay for good, and the rest goes on without that place.
 *
 * It is worked out as far as someone asks for. What comes out for a width doesn't depend on what was asked for before.
 */
export class Wavefront {
  /** What each edge has been at first. */
  readonly #first = new Map<Edge, Border>();
  readonly #moving = new Set<Border>();
  readonly #byEdge = new Map<Edge, MovingEdge>();
  #now = 0;
  #steps = 0;
  #lastChange = 0;
  /** Corners know what they run into up to here. */
  #horizon = 8;
  /** What it has fallen into stays apart. Several rings can still become one. */
  readonly #hasOneRing: boolean;
  /** Something is wrong, and strips stay as wide as they are now. */
  #isStuck = false;

  /** Each ring is a closed border of the gap, in order. */
  constructor(rings: readonly (readonly Edge[])[]) {
    this.#hasOneRing = rings.length === 1;
    for (const edge of rings.flat()) this.#byEdge.set(edge, { edge, borders: new Set(), changes: 0 });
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

  /** The half width at which nothing white is left. null if that can't be worked out. */
  closesAt(): number | null {
    for (let width = this.#horizon; this.#moving.size > 0; width *= 2) {
      this.#goTo(width);
      if (width > FARTHEST || this.#isStuck) return null;
    }
    return this.#lastChange;
  }

  /** Where the area that an edge has covered ends, from the start of the edge to its end. */
  pathOf(edge: Edge, halfWidth: number): readonly Mark[] {
    this.#goTo(halfWidth);
    const width = this.#isStuck ? Math.min(this.#now, halfWidth) : halfWidth;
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

  /** Works out everything up to a width. */
  #goTo(width: number): void {
    if (width <= this.#now || this.#isStuck) return;
    if (width > this.#horizon) {
      while (width > this.#horizon) this.#horizon *= 2;
      for (const { start } of this.#moving) this.#look(start);
    }
    for (;;) {
      const next = this.#next();
      if (!next || next.width > width) break;
      this.#now = Math.max(this.#now, next.width);
      // Each border closes once, and each tip runs into something once.
      this.#steps += 1;
      this.#isStuck = this.#steps > 3 * this.#byEdge.size;
      if (this.#isStuck) return;
      if (next.into) this.#split(next.border, next.into);
      else this.#close(next.border);
    }
    this.#now = width;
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
    const hits = [...this.#byEdge.values()].flatMap((on) => this.#hitOn(on, corner) ?? []);
    corner.hits = hits.sort((a, b) => a.width - b.width);
  }

  #hitOn(on: MovingEdge, { before, after, from, speed }: Corner): Hit | null {
    const { edge } = on;
    if (edge === before || edge === after) return null;
    const n = inwards(edge);
    const closing = 1 - dot(n, speed);
    if (closing < BORDER.nothing) return null;
    const away = dot(n, from) - dot(n, edge.from) - from.width;
    if (away < -BORDER.met) return null;
    const width = from.width + Math.max(0, away) / closing;
    return width <= this.#horizon ? { width, on, missedAt: -1 } : null;
  }

  /** What happens next: a border closes, or its start is a tip that runs into others. */
  #next(): { readonly width: number; readonly border: Border; readonly into: Opening | null } | null {
    let first: { width: number; border: Border; into: Opening | null } | null = null;
    for (const border of this.#moving) {
      if (!first || border.closes < first.width) first = { width: border.closes, border, into: null };
    }
    for (const border of this.#moving) {
      for (const hit of border.start.hits) {
        const { width, on } = hit;
        // One that closes at the same time comes first.
        if (first && width > first.width - BORDER.nothing) break;
        if (width < this.#now - BORDER.width || hit.missedAt === on.changes) continue;
        const into = this.#openingFor(border, on, width);
        if (!into) {
          hit.missedAt = on.changes;
          continue;
        }
        first = { width, border, into };
        break;
      }
    }
    return first && Number.isFinite(first.width) ? first : null;
  }

  /** Where the tip at the start of a border runs into what is left of an edge. */
  #openingFor(tip: Border, { edge, borders }: MovingEdge, width: number): Opening | null {
    const at = dot(edge.along, tip.start.place(width));
    for (const border of borders) {
      const past = at - dot(edge.along, border.start.place(width));
      const left = dot(edge.along, border.end.place(width)) - at;
      if (past < -BORDER.met || left < -BORDER.met || (this.#hasOneRing && !ringOf(tip).includes(border)))
        continue;
      if (past > BORDER.met && left > BORDER.met) return [border, border];
      if (past <= BORDER.met && fitsInto(tip, border)) return [border.before, border];
      if (left <= BORDER.met && fitsInto(tip, border.after)) return [border, border.after];
    }
    return null;
  }

  /** Nothing is left of a border. Those beside it meet, at one of its ends if they aren't in one place. */
  #close(border: Border, meet = border.start.at(this.#now)): void {
    const { before, after, start, end } = border;
    if (before === after || before === border) {
      this.#finish(border);
      return;
    }
    const from = start.at(this.#now);
    const to = border.long(this.#now) < BORDER.met ? from : end.at(this.#now);
    this.#stop(border, [from, to]);
    this.#tidy(this.#connect(before, after, { from, meet, to }, start.turn + end.turn));
  }

  /** Nothing is left inside of a ring. */
  #finish(border: Border): void {
    for (const one of ringOf(border)) {
      this.#stop(one, [one.start.at(this.#now), one.end.at(this.#now)]);
    }
  }

  /** The tip at the start of a border runs into others. That divides what is left of the gap, or makes one ring of two. */
  #split(tip: Border, [last, next]: Opening): void {
    const { before, start: corner } = tip;
    const mark = corner.at(this.#now);
    let [one, other] = [last, next];
    if (one === other) {
      const border = one;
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
    const at = { from: mark, meet: mark, to: mark };
    const first = this.#connect(before, other, at);
    const second = this.#connect(one, tip, at);
    this.#tidy(first);
    if (!second.became) this.#tidy(second);
  }

  /**
   * Two borders that weren't next to each other are now. The first one has ended at `from` so far, and the second one has begun
   * at `to`. Returns what the first one is now.
   */
  #connect(before: Border, after: Border, { from, meet, to }: Meeting, turn?: number): Border {
    const corner = new Corner(meet, before.edge, after.edge, turn);
    const one = this.#start(before.edge, before.start, corner);
    const other = this.#start(after.edge, corner, after.end);
    if (before.before === after) {
      link(other, one);
    } else {
      link(before.before, one);
      link(other, after.after);
    }
    link(one, other);
    this.#stop(before, [one, meet, from]);
    this.#stop(after, [to, meet, other]);
    return one;
  }

  /** Looks after what has just been connected at the end of a border. */
  #tidy(one: Border): void {
    const other = one.after;
    if (other === one || other.after === one) {
      this.#finish(one);
    } else if (one.end.turn > Math.PI - BORDER.facing) {
      // They face each other, so there is nothing between them as far as the shorter one goes.
      if (one.long(this.#now) < other.long(this.#now)) this.#close(one);
      else this.#close(other, other.end.at(this.#now));
    } else {
      this.#look(one.end);
    }
  }
}

/**
 * Several corners can be in one place. A tip runs into the one that has it in the white area between its two borders. Those that
 * begin in one place part there.
 */
function fitsInto(tip: Border, border: Border): boolean {
  if (border.start.from === tip.start.from || border.before === tip || border === tip.before) return false;
  const white = angleBetween(border.edge.along, turnedBack(border.before.edge.along));
  const solid = angleBetween(turnedBack(tip.before.edge.along), tip.edge.along);
  const first = angleBetween(border.edge.along, turnedBack(tip.before.edge.along));
  return first + solid < white + BORDER.nearlyParallel;
}

const turnedBack = ({ x, y }: At): At => ({ x: -x, y: -y });
/** From one direction to another, towards the gap. Slightly less than a full turn is none. */
function angleBetween(from: At, to: At): number {
  const angle = Math.atan2(cross(from, to), dot(from, to));
  return angle < -BORDER.nearlyParallel ? angle + 2 * Math.PI : angle;
}

function ringOf(border: Border): readonly Border[] {
  const ring = [border];
  for (let next = border.after; next !== border; next = next.after) ring.push(next);
  return ring;
}

function link(before: Border, after: Border): void {
  before.after = after;
  after.before = before;
}
