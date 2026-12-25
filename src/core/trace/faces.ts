import { defined } from '../brand.ts';
import { contains, signedArea } from '../geometry/polygon.ts';
import { intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { add, cross, distance, dot, norm, scale, subtract } from '../geometry/vector.ts';
import { MITER_LIMIT } from './clipper.ts';
import type { Crossings, Stop } from './crossings.ts';
import type { Section, StripPoint } from './sections.ts';
import type { Strip } from './strip.ts';
import { type Edge, type Mark, Wavefront } from './wavefront.ts';

type At = Point<'group'>;

/** A place where strips cross, or where one ends. */
export interface Place {
  /**
   * Strips can lie across each other without crossing, as at the rim or where tiles overlap. A strip passes alone where the one
   * that it would cross is missing.
   */
  readonly kind: 'crossing' | 'overlap' | 'passage' | 'end' | 'unclear';
  readonly at: At;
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
  /** Whether the strip passes over another one at the end of this side. */
  readonly isOver: boolean;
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
  /** Strips are all around it, and no loose end is in it. */
  readonly isGap: boolean;
  /** Nothing is between its strips, because they lie on each other. */
  readonly isFlat: boolean;
}

export interface Faces {
  /**
   * For each section of each strip, its sides in the direction of the strip, or the one round its end. Several if other strips
   * lie across it, and none if it has no length.
   */
  readonly sides: readonly (readonly (readonly Side[])[])[];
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
  const parts = strips.map(({ strip, sections }, i) =>
    sections.map((points, section): Part => {
      const line = lineOf(sections, section, strip.closed);
      const from = places.of(points[0]);
      // A loop that crosses nothing begins and ends anywhere.
      const isLoop = strip.closed && sections.length === 1;
      const start: Place = isLoop ? { kind: 'passage', at: from.at } : from;
      return {
        strip: i,
        section,
        line: withEnds(line, start, isLoop ? start : places.of(points.at(-1))),
        from: start,
        to: isLoop ? start : places.of(points.at(-1)),
        isOver: { start: places.isOverAt(points[0]), end: places.isOverAt(points.at(-1)) },
      };
    }),
  );
  const cuts = cutsOf(parts.flat());
  const sides = parts.map((ofStrip) => ofStrip.map((part) => sidesOf(part, cuts.get(part) ?? [])));
  const all = sides.flat(2).flatMap((side) => [side, side.twin as Writable<Side>]);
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
    sides: sides.map((ofStrip) =>
      ofStrip.map((ofSection) => ofSection.map((side) => round.get(side) ?? side)),
    ),
    all: groupRings(ringsOf(left)),
  };
}

/** A section of a strip between two places. */
interface Part {
  readonly strip: number;
  readonly section: number;
  readonly line: readonly At[];
  readonly from: Place;
  readonly to: Place;
  readonly isOver: { readonly start: boolean; readonly end: boolean };
}

/** Where a strip that has nothing to do with it lies across a part. */
interface Cut {
  readonly place: Place;
  readonly isOver: boolean;
  /** The position of the segment, and how far along it. */
  readonly segment: number;
  readonly along: number;
}

/** px. Strips that only touch can cross by a little because of rounding. */
const TOUCH = 0.05;

/**
 * Finds where lines cross although the strips don't: paper that sticks out at the rim, or tiles that overlap. The later strip is
 * simply on top there.
 */
function cutsOf(parts: readonly Part[]): ReadonlyMap<Part, readonly Cut[]> {
  const segments = parts.flatMap((part) =>
    part.line.slice(1).map((to, segment) => {
      const from = defined(part.line[segment], 'point');
      const [left, right] = from.x < to.x ? [from.x, to.x] : [to.x, from.x];
      return {
        part,
        segment,
        from,
        to,
        left,
        right,
        top: Math.min(from.y, to.y),
        bottom: Math.max(from.y, to.y),
      };
    }),
  );
  segments.sort((a, b) => a.left - b.left);
  const cuts = new Map<Part, Cut[]>();
  const add = (part: Part, cut: Cut) => {
    const others = cuts.get(part);
    if (others) others.push(cut);
    else cuts.set(part, [cut]);
  };
  segments.forEach((one, i) => {
    for (let k = i + 1; k < segments.length; k += 1) {
      const other = segments[k];
      if (!other || other.left > one.right) break;
      if (other.top > one.bottom || other.bottom < one.top) continue;
      const meeting = intersect([one.from, one.to], [other.from, other.to]);
      if (!meeting || meeting.t <= 0 || meeting.t >= 1 || meeting.u <= 0 || meeting.u >= 1) continue;
      const at = meeting.point;
      const isAtEnd = ({ from, to }: { from: At; to: At }) =>
        distance(from, at) < TOUCH || distance(to, at) < TOUCH;
      if (isAtEnd(one) && isAtEnd(other)) continue;
      const [a, b] = [subtract(one.to, one.from), subtract(other.to, other.from)];
      const isAlongIt = Math.abs(cross(a, b)) < 0.02 * norm(a) * norm(b);
      const place: Place = { kind: isAlongIt ? 'unclear' : 'overlap', at };
      const isLater =
        one.part.strip - other.part.strip ||
        one.part.section - other.part.section ||
        one.segment - other.segment;
      add(one.part, { place, isOver: isLater > 0, segment: one.segment, along: meeting.t });
      add(other.part, { place, isOver: isLater < 0, segment: other.segment, along: meeting.u });
    }
  });
  return cuts;
}

/** The sides of a part in the direction of the strip, one after the other. */
function sidesOf(part: Part, cuts: readonly Cut[]): readonly Writable<Side>[] {
  if (part.line.length < 2) return [];
  const sorted = [...cuts].sort((a, b) => a.segment - b.segment || a.along - b.along);
  const ends = [
    { place: part.from, isOver: part.isOver.start, segment: -1 },
    ...sorted,
    { place: part.to, isOver: part.isOver.end, segment: part.line.length - 1 },
  ];
  return ends.slice(1).map((to, i) => {
    const from = defined(ends[i], 'end');
    const [first, last] = [i === 0 ? [] : [from.place.at], i === ends.length - 2 ? [] : [to.place.at]];
    const line = [...first, ...part.line.slice(from.segment + 1, to.segment + 1), ...last];
    const there = sideAlong(line, from.place, to.place, to.isOver);
    const back = sideAlong(line.toReversed(), to.place, from.place, from.isOver);
    Object.assign(there, { strip: part.strip, section: part.section, twin: back });
    Object.assign(back, { strip: part.strip, section: part.section, twin: there });
    return there;
  });
}

/** Knows which points of strips are at one place. */
class Places {
  readonly #byStop = new Map<Stop, Place>();
  readonly #crossings: Crossings;
  readonly #isNonPlanar: (point: StripPoint) => boolean;
  readonly #loose = new Map<StripPoint, Place>();
  readonly #strips: Sections;

  constructor(strips: Sections, crossings: Crossings, isNonPlanar: (point: StripPoint) => boolean) {
    this.#strips = strips;
    this.#crossings = crossings;
    this.#isNonPlanar = isNonPlanar;
    for (const stop of crossings.stops.flat()) {
      if (this.#byStop.has(stop)) continue;
      const others = crossings.across(stop);
      const here = [stop, ...others];
      const [other] = others;
      const points = here.flatMap((one) => one.points.map(({ at }) => at));
      const at = scale(points.reduce(add), 1 / points.length);
      const isPlain = !here.some((one) => one.onBothLevels || one.points.some(isNonPlanar));
      const isCrossing =
        other !== undefined &&
        here.length === 2 &&
        crossings.across(other).length === 1 &&
        this.#isOver(stop) !== this.#isOver(other);
      const kind = !isPlain ? 'unclear' : !other ? 'passage' : isCrossing ? 'crossing' : 'unclear';
      const place: Place = { kind, at };
      for (const one of here) this.#byStop.set(one, place);
    }
  }

  #isOver({ strip, position }: Stop): boolean {
    return defined(this.#strips[strip], 'strip').strip.startsOver === (position % 2 === 0);
  }

  /** Whether a strip is on top at a point of it. */
  isOverAt(point: StripPoint | undefined): boolean {
    const stop = point && this.#crossings.at(point);
    return stop !== undefined && this.#isOver(stop);
  }

  of(point: StripPoint | undefined): Place {
    const stop = point && this.#crossings.at(point);
    const known = stop && this.#byStop.get(stop);
    if (known && point && !this.#isNonPlanar(point)) return known;
    if (!point) throw new Error('Missing point of a section');
    const place = this.#loose.get(point) ?? {
      kind: known ? ('unclear' as const) : ('end' as const),
      at: point.at,
    };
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

function sideAlong(line: readonly At[], from: Place, to: Place, isOver: boolean): Writable<Side> {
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
  const blunt = edges.flatMap((edge, i) => {
    const next = edges[i + 1];
    if (!next || !isTooSharp(edge, next)) return [edge];
    const [across, along] = [add(edge.along, next.along), { x: edge.along.y, y: -edge.along.x }];
    const length = norm(across);
    const cut = length > 1e-6 ? scale(across, 1 / length) : along;
    return [edge, { from: edge.to, to: next.from, along: cut, moves: true }];
  });
  return { from, to, end: null, isOver, edges: blunt } as unknown as Writable<Side>;
}

/** On the outer side of such a bend, the outline is cut off at half the width of the strip. */
const isTooSharp = (a: Edge, b: Edge): boolean =>
  cross(a.along, b.along) <= 0 && 1 + dot(a.along, b.along) < 2 / MITER_LIMIT ** 2;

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
  const inOrder = (a: Side, b: Side): number => {
    const [one, other] = [angleOf(a), angleOf(b)];
    if (Math.abs(one - other) > 1e-6) return one - other;
    // Two strips lie on each other. From the other end, they have to be in the opposite order.
    return (a.strip - b.strip || a.section - b.section) * (one > 0 ? 1 : -1);
  };
  for (const around of leaving.values()) {
    around.sort(inOrder);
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
  there.isOver = back.isOver;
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

const lengthAround = (corners: readonly At[]): number =>
  corners.reduce(
    (sum, corner, i) => sum + distance(corner, defined(corners[(i + 1) % corners.length], 'corner')),
    0,
  );

/** A ring that goes round the outside of its strips is part of the face that these strips are in. */
function groupRings(rings: readonly (readonly Side[])[]): readonly Face[] {
  const known = rings.map((sides) => {
    const corners = sides.flatMap(({ edges }) => edges.map(({ from }) => from));
    return { sides, corners, area: signedArea(corners), places: new Set(sides.map(({ from }) => from)) };
  });
  type Ring = (typeof known)[number];
  const isFlat = ({ sides, corners, area }: Ring) =>
    sides.every(({ end }) => end === null) && 2 * Math.abs(area) < TOUCH * lengthAround(corners);
  const flat = known.filter(isFlat);
  const inner = known.filter((ring) => ring.area > 0 && !isFlat(ring));
  const outer = known.filter((ring) => ring.area <= 0 && !isFlat(ring));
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
      isFlat: group.some(isFlat),
      isGap: group.some((ring) => inner.includes(ring)) && all.flat().every(({ end }) => end === null),
    };
    for (const side of all.flat()) (side as Writable<Side>).face = face;
    return face;
  };
  const rim = inside.get(null);
  return [
    ...inner.map((ring) => faceOf([ring, ...(inside.get(ring) ?? [])])),
    ...flat.map((ring) => faceOf([ring])),
    ...(rim ? [faceOf(rim)] : []),
  ];
}
