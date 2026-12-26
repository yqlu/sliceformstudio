import { defined, type TileId } from '../brand.ts';
import { contains, signedArea } from '../geometry/polygon.ts';
import type { Point } from '../geometry/space.ts';
import { add, cross, distance, dot, norm, scale, subtract } from '../geometry/vector.ts';
import { BORDER } from '../tolerances.ts';
import { MITER_LIMIT } from './clipper.ts';
import type { Crossings, Stop } from './crossings.ts';
import { type Leg, legsOf } from './legs.ts';
import { Places } from './meetings.ts';
import type { Section, StripPoint } from './sections.ts';
import { type Edge, type Mark, Wavefront } from './wavefront.ts';

type At = Point<'group'>;

/** Two strips cross. For each of them, a side that arrives there. */
interface Crossing {
  readonly over: Side;
  readonly under: Side;
}

/** A place where strips cross or meet. */
export interface Place {
  readonly at: Mark;
  /** null where strips touch at a bend or end, where more than two cross in one place, and at an overlap. */
  readonly crossing: Crossing | null;
  /** Two strips lie across each other here without a crossing, as where tiles overlap. */
  readonly isOverlap: boolean;
}

/** One side of a strip between two places, walked along so that x turns to y to get to what is beside it. */
export interface Side {
  readonly strip: number;
  /** Strips in others can lie on it, but nothing here depends on them. */
  readonly plane: object;
  readonly from: Place;
  readonly to: Place;
  readonly isLoose: boolean;
  /** Along the middle line of the strip. */
  readonly edges: readonly Edge[];
  /** The other side of the strip there, the other way round. */
  readonly twin: Side;
  /** The same side of the strip behind the place where this one ends. null if the strip ends there. */
  readonly onward: Side | null;
  /** The sides before and after it around the area beside it. Loose ends don't count, and have none. */
  readonly before: Side;
  readonly after: Side;
  /** null if the strip has its full width on this side. */
  readonly gap: Gap | null;
}

/** An area between strips that crossings close in on all sides. */
export interface Gap {
  readonly rings: readonly (readonly Side[])[];
  readonly wavefront: Wavefront;
}

/** What the strips of a group are drawn from. */
export interface StripPieces {
  /** For each strip, its sides in its direction. None where it can't be seen. */
  readonly sides: readonly (readonly Side[])[];
  readonly gaps: readonly Gap[];
}

type BuiltSide = { -readonly [K in keyof Omit<Side, 'edges' | 'twin'>]: Side[K] } & {
  edges: Edge[];
  twin: BuiltSide;
};

/** A part of a strip between two places. */
interface Part {
  readonly places: Places;
  readonly line: readonly Mark[];
  readonly side: BuiltSide;
  /** Where its strip crosses another one at its start and its end. */
  readonly start: Stop | null;
  readonly end: Stop | null;
}

/** A strip at a place. One of the two parts is missing if it ends there. */
interface Pass {
  readonly arriving: Part | undefined;
  readonly leaving: Part | undefined;
}

/** `isNonPlanar` says whether a strip jumps at a point, and `planeOf` in which plane a tile lies. */
export function findGaps(
  strips: readonly {
    readonly sections: readonly Section[];
    readonly closed: boolean;
    readonly startsOver: boolean;
  }[],
  crossings: Crossings,
  isNonPlanar: (point: StripPoint) => boolean,
  planeOf: (tile: TileId) => object,
): StripPieces {
  const known = new Map<object, Places>();
  const placesAt = (tile: TileId): Places => {
    const plane = planeOf(tile);
    const places = known.get(plane) ?? new Places();
    known.set(plane, places);
    return places;
  };
  const parts = partsOf(legsOf(strips, crossings, placesAt, isNonPlanar));
  const passes = new Map<Mark, Pass[]>();
  const addPass = (place: Mark, pass: Pass) => {
    const others = passes.get(place);
    if (others) others.push(pass);
    else passes.set(place, [pass]);
  };
  parts.forEach((own, s) => {
    const isClosed = strips[s]?.closed;
    own.forEach((part, i) => {
      const before = own[i - 1] ?? (isClosed ? own.at(-1) : undefined);
      const after = own[i + 1] ?? (isClosed ? own[0] : undefined);
      const [start, end] = [defined(part.line[0], 'start'), defined(part.line.at(-1), 'end')];
      if (before?.line.at(-1) !== start) addPass(start, { arriving: undefined, leaving: part });
      addPass(end, { arriving: part, leaving: after?.line[0] === end ? after : undefined });
    });
  });
  const isOver = ({ strip, position }: Stop) =>
    defined(strips[strip], 'strip').startsOver === (position % 2 === 0);
  for (const [at, there] of passes) connect(at, there, isOver);
  const held = parts.flat().filter(({ side }) => !side.isLoose);
  const gaps = [...known.values()].flatMap((plane) =>
    gapsBetween(ringsOf(held.flatMap(({ places, side }) => (places === plane ? [side, side.twin] : [])))),
  );
  return { sides: parts.map((own) => own.map(({ side }) => side)), gaps };
}

/** Loose ends make no places where they lie on something. */
function partsOf(legs: readonly (readonly Leg[])[]): readonly (readonly Part[])[] {
  const held = legs.flat().filter(({ isLoose }) => !isLoose);
  const ways = new Map<Leg, { readonly line: readonly Mark[]; readonly isOnTop: readonly boolean[] }>();
  for (const places of new Set(held.map((leg) => leg.places))) {
    const own = held.filter((leg) => leg.places === places);
    const lines = places.throughMeetings(own.map(({ line }) => line));
    const isOnTop = topLinks(lines);
    own.forEach((leg, i) => {
      ways.set(leg, { line: defined(lines[i], 'line'), isOnTop: defined(isOnTop[i], 'links') });
    });
  }
  const visits = new Map<Mark, number>();
  for (const { line, isOnTop } of ways.values()) {
    line.forEach((place, k) => {
      const isThere = [isOnTop[k - 1], isOnTop[k]].filter(Boolean).length;
      // A strip that goes on there is a reason to stop only if another one is there as well.
      if (isThere > 0) visits.set(place, (visits.get(place) ?? 0) + (isThere === 2 ? 1 : 2));
    });
  }
  return legs.map((ofStrip, strip) =>
    ofStrip.flatMap((leg): readonly Part[] => {
      const { places, start, end, isLoose } = leg;
      const way = ways.get(leg);
      const sides = (line: readonly Mark[]) => sidesAlong({ strip, plane: places, isLoose }, line);
      if (!way) return [{ places, line: leg.line, side: sides(leg.line), start, end }];
      const stops = way.line.flatMap((place, i) => ((visits.get(place) ?? 0) > 1 ? [i] : []));
      return stops.slice(1).flatMap((last, i): readonly Part[] => {
        const first = defined(stops[i], 'start');
        if (!way.isOnTop[first]) return [];
        const between = way.line.slice(first, last + 1);
        return [
          {
            places,
            line: between,
            side: sides(between),
            start: first === 0 ? start : null,
            end: last === way.line.length - 1 ? end : null,
          },
        ];
      });
    }),
  );
}

/** For each line, which of the ways from one place to the next it has. Where strips lie on each other, only the last one shows. */
function topLinks(lines: readonly (readonly Mark[])[]): readonly (readonly boolean[])[] {
  const top = new Map<Mark, Map<Mark, object>>();
  const links = lines.map((line) =>
    line.slice(1).map((to, i) => {
      const [link, from] = [{}, defined(line[i], 'place')];
      const [first, last] = isBefore(from, to) ? [from, to] : [to, from];
      const others = top.get(first) ?? new Map<Mark, object>();
      top.set(first, others.set(last, link));
      return { link, others, last };
    }),
  );
  return links.map((ofLine) => ofLine.map(({ link, others, last }) => others.get(last) === link));
}

const isBefore = (one: At, other: At): boolean => one.x < other.x || (one.x === other.x && one.y < other.y);

/** Both sides of a part of a strip. What is around them follows. */
function sidesAlong(of: Pick<Side, 'strip' | 'plane' | 'isLoose'>, line: readonly Mark[]): BuiltSide {
  const [there, back] = [line, line.toReversed()].map(
    (points) => ({ ...of, onward: null, gap: null, edges: edgesAlong(points) }) as unknown as BuiltSide,
  ) as [BuiltSide, BuiltSide];
  there.twin = back;
  back.twin = there;
  return there;
}

function edgesAlong(line: readonly Mark[]): Edge[] {
  const corners = straightened(line);
  const edges = corners.slice(1).map((to, i): Edge => {
    const from = defined(corners[i], 'corner');
    return { from, to, along: scale(subtract(to, from), 1 / distance(from, to)) };
  });
  return edges.flatMap((edge, i) => {
    const next = edges[i + 1];
    return next ? [edge, ...bluntEdge(edge, next)] : [edge];
  });
}

/** Without points where it goes straight on. */
const straightened = (line: readonly Mark[]): readonly Mark[] =>
  line.filter((at, i) => {
    const [before, after] = [line[i - 1], line[i + 1]];
    if (!before || !after) return true;
    const [a, b] = [subtract(at, before), subtract(after, at)];
    return Math.abs(cross(a, b)) > BORDER.parallel * norm(a) * norm(b) || dot(a, b) < 0;
  });

/** On the outer side of a sharp bend, the outline is cut off at half the width of the strip. */
export function bluntEdge(edge: Edge, next: Edge): readonly Edge[] {
  const isSharp =
    cross(edge.along, next.along) <= 0 && 1 + dot(edge.along, next.along) < 2 / MITER_LIMIT ** 2;
  if (!isSharp) return [];
  const across = add(edge.along, next.along);
  const length = norm(across);
  // Where it turns right back, across the strip.
  const along = length > BORDER.parallel ? scale(across, 1 / length) : { x: edge.along.y, y: -edge.along.x };
  return [{ from: edge.to, to: next.from, along }];
}

/** Finds the side that comes after each one that ends at a place, and which strip is on top there. */
function connect(at: Mark, passes: readonly Pass[], isOver: (stop: Stop) => boolean): void {
  const angleOf = ({ edges }: BuiltSide) => {
    const { x, y } = defined(edges[0], 'edge').along;
    return Math.atan2(y, x);
  };
  const arms = passes
    .flatMap(({ arriving, leaving }) => [arriving?.side.twin ?? [], leaving?.side ?? []].flat())
    .sort((a, b) => angleOf(a) - angleOf(b));
  const crossing = crossingOf(passes, isOver);
  const place: Place = { at, crossing, isOverlap: !crossing && isOverlap(passes, arms) };
  for (const { arriving, leaving } of passes) {
    if (!arriving || !leaving) continue;
    arriving.side.onward = leaving.side;
    leaving.side.twin.onward = arriving.side.twin;
  }
  for (const side of arms) {
    side.from = place;
    side.twin.to = place;
  }
  const held = arms.filter(({ isLoose }) => !isLoose);
  held.forEach((side, i) => {
    // Who comes in along one of them leaves along the one before.
    const next = defined(held.at(i - 1), 'side that leaves');
    side.twin.after = next;
    next.before = side.twin;
  });
}

/** Which one is on top where two strips cross. If their levels say nothing, it is the later one, as anywhere else. */
function crossingOf(passes: readonly Pass[], isOver: (stop: Stop) => boolean): Crossing | null {
  const [one, other] = passes;
  if (!one || !other || passes.length > 2) return null;
  const [first, second] = [stopsOf(one), stopsOf(other)];
  if (first.length === 0 || second.length === 0) return null;
  const levelOf = (stops: readonly Stop[]): boolean | null => {
    const levels = new Set(stops.map(isOver));
    return levels.size > 1 || stops.some(({ onBothLevels }) => onBothLevels)
      ? null
      : (stops.map(isOver)[0] ?? null);
  };
  const [level, across] = [levelOf(first), levelOf(second)];
  const isFirstOver = level === null ? across === false : level && !across;
  const sideOf = ({ arriving, leaving }: Pass): Side => defined(arriving?.side ?? leaving?.side.twin, 'side');
  return isFirstOver
    ? { over: sideOf(one), under: sideOf(other) }
    : { over: sideOf(other), under: sideOf(one) };
}

const stopsOf = ({ arriving, leaving }: Pass): readonly Stop[] =>
  [arriving?.end, leaving?.start].flatMap((stop) => stop ?? []);

/** Whether two strips lead across each other. If not, they only touch. */
function isOverlap([one, other, ...more]: readonly Pass[], around: readonly BuiltSide[]): boolean {
  if (!one?.arriving || !one.leaving || !other?.arriving || !other.leaving || more.length > 0) return false;
  const own = [one.leaving.side, one.arriving.side.twin];
  return around.every((side, i) => own.includes(side) !== own.includes(defined(around.at(i - 1), 'side')));
}

/** The middle lines around a gap. */
export const outlinesOf = ({ rings }: Gap): readonly (readonly At[])[] =>
  rings.map((sides) => sides.flatMap(({ edges }) => edges.map(({ from }) => from)));

function ringsOf(all: readonly BuiltSide[]): readonly (readonly BuiltSide[])[] {
  const done = new Set<Side>();
  return all.flatMap((start) => {
    const ring: BuiltSide[] = [];
    for (let side = start; !done.has(side); side = side.after as BuiltSide) {
      done.add(side);
      ring.push(side);
    }
    return ring.length > 0 ? [ring] : [];
  });
}

interface Ring {
  readonly sides: readonly BuiltSide[];
  readonly corners: readonly At[];
  readonly area: number;
}

/** What strips that meet have around them is a ring as well. It is part of the gap that they are in, if they are in one. */
function gapsBetween(rings: readonly (readonly BuiltSide[])[]): readonly Gap[] {
  const known = rings.map((sides): Ring => {
    const corners = sides.flatMap(({ edges }) => edges.map(({ from }) => from));
    return { sides, corners, area: signedArea(corners) };
  });
  const groups = connected(known).map((group) => {
    const outer = group.reduce((least, ring) => (ring.area < least.area ? ring : least));
    return { outer, inner: group.filter((ring) => ring !== outer) };
  });
  const inner = groups.flatMap((group) => group.inner);
  const inside = new Map(inner.map((ring): [Ring, Ring[]] => [ring, [ring]]));
  for (const { outer, inner: own } of groups) {
    const isOwn = new Set(own);
    const around = inner
      .filter((ring) => !isOwn.has(ring) && outer.corners.every((corner) => contains(ring.corners, corner)))
      .sort((one, other) => one.area - other.area)[0];
    if (around) inside.get(around)?.push(outer);
  }
  return [...inside.values()]
    .filter((all) => all.every(({ sides }) => sides.every(({ to }) => !to.isOverlap)))
    .map(gapOf);
}

/** Rings that have a place in common, directly or by way of others. */
function connected(rings: readonly Ring[]): readonly (readonly Ring[])[] {
  const at = new Map<Place, Ring[]>();
  for (const ring of rings) {
    for (const { from } of ring.sides) {
      const others = at.get(from);
      if (others) others.push(ring);
      else at.set(from, [ring]);
    }
  }
  const left = new Set(rings);
  return rings.flatMap((first) => {
    if (!left.delete(first)) return [];
    const group = [first];
    for (const ring of group) {
      for (const other of ring.sides.flatMap(({ from }) => at.get(from) ?? [])) {
        if (left.delete(other)) group.push(other);
      }
    }
    return [group];
  });
}

function gapOf(rings: readonly Ring[]): Gap {
  const sides = rings.flatMap((ring) => ring.sides);
  for (const side of sides) {
    const [last, first] = [side.edges.at(-1), side.after.edges[0]];
    side.edges.push(...bluntEdge(defined(last, 'edge'), defined(first, 'edge')));
  }
  const gap: Gap = {
    rings: rings.map((ring) => ring.sides),
    wavefront: new Wavefront(rings.map((ring) => ring.sides.flatMap(({ edges }) => edges))),
  };
  for (const side of sides) side.gap = gap;
  return gap;
}
