import { defined } from '../brand.ts';
import { contains, signedArea } from '../geometry/polygon.ts';
import { distanceToSegment, intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { add, cross, distance, dot, norm, samePlace, scale, subtract } from '../geometry/vector.ts';
import type { Crossings, Stop } from './crossings.ts';
import type { Section, StripPoint } from './sections.ts';
import type { Strip } from './strip.ts';
import { type Edge, type Mark, Wavefront } from './wavefront.ts';

type At = Point<'group'>;

/** A place where strips cross, or where one ends. */
export interface Place {
  readonly kind: 'crossing' | 'end' | 'unclear';
  readonly at: At;
  /** At a crossing, the strip on top. */
  readonly over: number | null;
}

/**
 * One side of a section of a strip, walked along so that the face beside it is where x turns to get to y. Where a strip ends, it
 * goes round that end and back on the other side.
 */
export interface Side {
  readonly strip: number;
  readonly section: number;
  readonly from: Place;
  readonly to: Place;
  /** The loose end that it goes round. null if it leads from one crossing to another. */
  readonly end: Place | null;
  /** Along the middle line of the strip. */
  readonly edges: readonly Edge[];
  /** The other side of the same section, the other way round. The same one if it goes round an end. */
  readonly twin: Side;
  /** Around the face. */
  readonly before: Side;
  readonly after: Side;
  readonly face: Face;
}

/** An area between the middle lines of strips. */
export interface Face {
  readonly rings: readonly (readonly Side[])[];
  readonly wavefront: Wavefront;
  /** Whether its borders cross each other, as they do where tiles overlap. Then nothing can be said about it. */
  readonly isTangled: boolean;
  /** Strips are all around it, and no loose end is in it. */
  readonly isClosed: boolean;
}

export interface Faces {
  /** For each section of each strip, its side in the direction of the strip, or the one round its end. null without a length. */
  readonly sides: readonly (readonly (Side | null)[])[];
  readonly all: readonly Face[];
}

type Writable<T> = { -readonly [K in keyof T]: T[K] };
type Sections = readonly { readonly strip: Strip; readonly sections: readonly Section[] }[];

/** px. Sections that are shorter have no direction. */
const NOTHING = 1e-3;
/** px. Without an extension, the end of a strip is right at a crossing. This gives it a side to be on. */
const STUB = 0.01;

/** All faces of a group of strips. `isNonPlanar` says whether a strip jumps at a point. */
export function facesOf(
  strips: Sections,
  crossings: Crossings,
  isNonPlanar: (point: StripPoint) => boolean,
): Faces {
  const places = new Places(strips, crossings, isNonPlanar);
  const sides: (Writable<Side> | null)[][] = strips.map(({ strip, sections }, i) =>
    sections.map((points, section) => {
      const line = lineOf(sections, section, strip.closed);
      const from = places.of(points[0]);
      // A loop that crosses nothing begins and ends anywhere.
      const to = strip.closed && sections.length === 1 ? from : places.of(points.at(-1));
      if (line.length < 2) return null;
      const path = withEnds(line, from, to);
      const [there, back] = [sideAlong(path, from, to), sideAlong(path.toReversed(), to, from)];
      Object.assign(there, { strip: i, section, twin: back });
      Object.assign(back, { strip: i, section, twin: there });
      return there;
    }),
  );
  const all = sides.flat().flatMap((side) => (side ? [side, side.twin as Writable<Side>] : []));
  connect(all);
  const round = new Map<Side, Writable<Side>>();
  for (const side of all) {
    if (side.after === side.twin) goRound(side, round);
  }
  const left = [...new Set(all.map((side) => round.get(side) ?? side))];
  // Two sides that meet share the place where they do.
  for (const { edges, after } of left) {
    const [last, first] = [defined(edges.at(-1), 'edge'), defined(after.edges[0], 'edge')];
    (last as Writable<Edge>).to = first.from;
  }
  return {
    sides: sides.map((ofStrip) => ofStrip.map((side) => side && (round.get(side) ?? side))),
    all: groupRings(ringsOf(left)),
  };
}

/** Knows which points of strips are at one place. */
class Places {
  readonly #byStop = new Map<Stop, Place>();
  readonly #crossings: Crossings;
  readonly #isNonPlanar: (point: StripPoint) => boolean;
  readonly #loose = new Map<StripPoint, Place>();

  constructor(strips: Sections, crossings: Crossings, isNonPlanar: (point: StripPoint) => boolean) {
    this.#crossings = crossings;
    this.#isNonPlanar = isNonPlanar;
    const isOver = ({ strip, position }: Stop) =>
      defined(strips[strip], 'strip').strip.startsOver === (position % 2 === 0);
    for (const stop of crossings.stops.flat()) {
      if (this.#byStop.has(stop)) continue;
      const others = crossings.across(stop);
      const here = [stop, ...others];
      const [other] = others;
      const points = here.flatMap((one) => one.points.map(({ at }) => at));
      const at = scale(points.reduce(add), 1 / points.length);
      const isClear =
        here.length === 2 &&
        other !== undefined &&
        crossings.across(other).length === 1 &&
        !here.some((one) => one.onBothLevels || one.points.some(isNonPlanar)) &&
        isOver(stop) !== isOver(other);
      const top = isClear ? (isOver(stop) ? stop : other) : null;
      const place: Place = { kind: isClear ? 'crossing' : 'unclear', at, over: top?.strip ?? null };
      for (const one of here) this.#byStop.set(one, place);
    }
  }

  of(point: StripPoint | undefined): Place {
    const stop = point && this.#crossings.at(point);
    const known = stop && this.#byStop.get(stop);
    if (known && point && !this.#isNonPlanar(point)) return known;
    if (!point) throw new Error('Missing point of a section');
    const place = this.#loose.get(point) ?? { kind: known ? 'unclear' : 'end', at: point.at, over: null };
    this.#loose.set(point, place);
    return place;
  }
}

/** Without points that are there twice. The end of a strip without an extension gets a little one. */
function lineOf(sections: readonly Section[], section: number, isClosed: boolean): readonly At[] {
  const points = withoutRepeats(defined(sections[section], 'section'));
  const [only, ...more] = points;
  if (more.length > 0 || !only || isClosed || sections.length < 2) return points;
  if (section === 0) {
    const [to] = withoutRepeats(defined(sections[1], 'section')).slice(1);
    return to ? [towards(only, to, -STUB), only] : points;
  }
  if (section < sections.length - 1) return points;
  const from = withoutRepeats(defined(sections[section - 1], 'section')).at(-2);
  return from ? [only, towards(only, from, -STUB)] : points;
}

const withoutRepeats = (points: Section): readonly At[] =>
  points
    .map(({ at }) => at)
    .filter((at, i, all) => i === 0 || distance(defined(all[i - 1], 'point'), at) > NOTHING);

const towards = (from: At, to: At, by: number): At =>
  add(from, scale(subtract(to, from), by / distance(from, to)));

/** Strips that cross at an edge between tiles can have slightly different points there. */
const withEnds = (line: readonly At[], from: Place, to: Place): readonly At[] =>
  line.map((at, i) =>
    i === 0 && from.kind !== 'end' ? from.at : i === line.length - 1 && to.kind !== 'end' ? to.at : at,
  );

function sideAlong(line: readonly At[], from: Place, to: Place): Writable<Side> {
  const marks = straightened(line).map(({ x, y }): Mark => ({ x, y, width: 0 }));
  const edges = marks.slice(1).map((end, i): Edge => {
    const start = defined(marks[i], 'corner');
    return {
      from: start,
      to: end,
      along: scale(subtract(end, start), 1 / distance(start, end)),
      moves: true,
    };
  });
  return { from, to, end: null, edges } as unknown as Writable<Side>;
}

/** Without points where it goes straight on. */
const straightened = (line: readonly At[]): readonly At[] =>
  line.filter((at, i) => {
    const [before, after] = [line[i - 1], line[i + 1]];
    if (!before || !after) return true;
    const [a, b] = [subtract(at, before), subtract(after, at)];
    return Math.abs(cross(a, b)) > 1e-6 * norm(a) * norm(b) || dot(a, b) < 0;
  });

/** Finds the side that comes after each one around its face. */
function connect(all: readonly Writable<Side>[]): void {
  const leaving = new Map<Place, Writable<Side>[]>();
  for (const side of all) {
    const others = leaving.get(side.from);
    if (others) others.push(side);
    else leaving.set(side.from, [side]);
  }
  const angleOf = ({ edges: [first] }: Side) => (first ? Math.atan2(first.along.y, first.along.x) : 0);
  for (const around of leaving.values()) {
    around.sort((a, b) => angleOf(a) - angleOf(b));
    around.forEach((side, i) => {
      // Who comes in along one of them leaves along the one before.
      const arriving = side.twin as Writable<Side>;
      const next = defined(around.at(i - 1), 'side');
      arriving.after = next;
      next.before = arriving;
    });
  }
}

/** Makes one side of two that meet at the loose end of a strip. That end stays where it is, however wide the strip is. */
function goRound(side: Writable<Side>, round: Map<Side, Writable<Side>>): void {
  const { twin } = side;
  const there = round.get(side) ?? side;
  const back = round.get(twin) ?? (twin as Writable<Side>);
  const [last, first] = [defined(there.edges.at(-1), 'edge'), defined(back.edges[0], 'edge')];
  const along = { x: last.along.y, y: -last.along.x };
  const end: Edge = { from: last.to, to: first.from, along, moves: false };
  if (there === back) {
    // Both ends of the strip are loose, and it crosses nothing.
    there.edges = [...there.edges, end];
    there.before = there;
    there.after = there;
    return;
  }
  const { after } = back;
  there.edges = [...there.edges, end, ...back.edges];
  there.to = back.to;
  there.end = side.to;
  there.after = after;
  there.twin = there;
  (after as Writable<Side>).before = there;
  round.set(side, there);
  round.set(twin, there);
}

function ringsOf(all: readonly Side[]): readonly (readonly Side[])[] {
  const done = new Set<Side>();
  return all.flatMap((start) => {
    const ring: Side[] = [];
    for (let side = start; !done.has(side); side = side.after) {
      done.add(side);
      ring.push(side);
    }
    return ring.length > 0 ? [ring] : [];
  });
}

/** A ring that goes round the outside of its strips is part of the face that these strips are in. */
function groupRings(rings: readonly (readonly Side[])[]): readonly Face[] {
  const known = rings.map((sides) => {
    const corners = sides.flatMap(({ edges }) => edges.map(({ from }) => from));
    return { sides, corners, area: signedArea(corners), places: new Set(sides.map(({ from }) => from)) };
  });
  type Ring = (typeof known)[number];
  const inner = known.filter(({ area }) => area > 0);
  const outer = known.filter(({ area }) => area <= 0);
  const inside = new Map<Ring | null, Ring[]>();
  for (const ring of outer) {
    const around = inner
      .filter(
        (other) =>
          ring.sides.every(({ from }) => !other.places.has(from)) &&
          ring.corners.every((corner) => contains(other.corners, corner)),
      )
      .sort((a, b) => a.area - b.area)[0];
    const others = inside.get(around ?? null);
    if (others) others.push(ring);
    else inside.set(around ?? null, [ring]);
  }
  const faceOf = (group: readonly Ring[]): Face => {
    const all = group.map(({ sides }) => sides);
    const edges = all.map((sides) => sides.flatMap((side) => side.edges));
    const face: Face = {
      rings: all,
      wavefront: new Wavefront(edges),
      isTangled: isTangled(edges),
      isClosed:
        group.length === 1 &&
        group.every(({ area, sides }) => area > 0 && sides.every(({ end }) => end === null)),
    };
    for (const side of all.flat()) (side as Writable<Side>).face = face;
    return face;
  };
  const rim = inside.get(null);
  return [...inner.map((ring) => faceOf([ring, ...(inside.get(ring) ?? [])])), ...(rim ? [faceOf(rim)] : [])];
}

/** px. Strips that only touch can cross by a little because of rounding. */
const TOUCH = 0.02;

function isTangled(rings: readonly (readonly Edge[])[]): boolean {
  const edges = rings.flat().filter(({ moves }) => moves);
  const boxes = edges.map(({ from, to }) => ({
    left: Math.min(from.x, to.x),
    right: Math.max(from.x, to.x),
    top: Math.min(from.y, to.y),
    bottom: Math.max(from.y, to.y),
  }));
  const order = edges.map((_, i) => i).sort((a, b) => (boxes[a]?.left ?? 0) - (boxes[b]?.left ?? 0));
  return order.some((i, n) => {
    const [own, box] = [edges[i], boxes[i]];
    if (!own || !box) return false;
    for (const k of order.slice(n + 1)) {
      const [other, near] = [edges[k], boxes[k]];
      if (!other || !near) continue;
      if (near.left > box.right) return false;
      if (near.top > box.bottom || near.bottom < box.top) continue;
      if (crossEachOther(own, other)) return true;
    }
    return false;
  });
}

/** Whether both go through each other, and not only touch at an end. */
function crossEachOther(a: Edge, b: Edge): boolean {
  if ([a.from, a.to].some((at) => samePlace(at, b.from, TOUCH) || samePlace(at, b.to, TOUCH))) return false;
  if (!intersect([a.from, a.to], [b.from, b.to])) return false;
  const gaps = [
    distanceToSegment(a.from, [b.from, b.to]),
    distanceToSegment(a.to, [b.from, b.to]),
    distanceToSegment(b.from, [a.from, a.to]),
    distanceToSegment(b.to, [a.from, a.to]),
  ];
  return Math.min(...gaps) > TOUCH;
}
