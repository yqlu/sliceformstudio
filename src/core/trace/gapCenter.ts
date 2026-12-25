import { defined } from '../brand.ts';
import { contains } from '../geometry/polygon.ts';
import { distanceToSegment, intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import {
  add,
  cross,
  direction,
  dot,
  type Line,
  norm,
  samePlace,
  scale,
  subtract,
} from '../geometry/vector.ts';

type At = Point<'group'>;

/** One straight part of the middle line of a strip next to a gap. */
export interface Border {
  readonly line: Line<'group'>;
  /** Of length 1. */
  readonly along: At;
  /** Of length 1, into the gap. */
  readonly inward: At;
}

/** A border of a gap, and the position of the side that it is part of. */
interface GapBorder extends Border {
  readonly side: number;
}

/** Where strips around a gap meet when they get wider: the middle of a circle that touches them. */
export interface GapCenter {
  readonly at: At;
  readonly radius: number;
  /** The strips that the circle touches, in the order of the sides. */
  readonly closers: readonly Closer[];
}

/** One of the strips that a gap closes between. */
export interface Closer {
  readonly side: number;
  /** Several next to a bend. */
  readonly touches: readonly Border[];
}

/** px. Lengths that are this close are the same but for rounding. */
const SAME = 1e-4;

/** Walking round a gap this way, 1 has it on the side to which x turns to get to y, and -1 on the other one. */
export type Turn = 1 | -1;

export function turnOf(sides: readonly (readonly At[])[]): Turn {
  const all = sides.flatMap((points) => points.slice(0, -1));
  const area = all.reduce((sum, p, i) => sum + cross(p, defined(all[(i + 1) % all.length], 'corner')), 0);
  return area < 0 ? -1 : 1;
}

export function bordersAlong(points: readonly At[], turn: Turn): readonly Border[] {
  return points.slice(1).map((to, i) => {
    const line: Line<'group'> = [defined(points[i], 'point'), to];
    const along = scale(direction(line), 1 / norm(direction(line)));
    return { line, along, inward: scale<'group'>({ x: -along.y, y: along.x }, turn) };
  });
}

/** How far a point is from the line through a border. Negative on the far side. */
export const away = ({ line, inward }: Border, at: At): number => dot(subtract(at, line[0]), inward);

/**
 * All centers with a radius up to `most`: where the gap or a part of it closes, and where all strips around it meet. A gap
 * has several if strips bend into it, because they leave a part on each side. The lines go round the gap.
 */
export function centersOf(sides: readonly (readonly At[])[], most: number): readonly GapCenter[] {
  const turn = turnOf(sides);
  const borders = sides.flatMap((points, side) =>
    bordersAlong(points, turn).map((border): GapBorder => ({ ...border, side })),
  );
  const polygon = borders.map(({ line }) => line[0]);
  const isClear = (at: At, radius: number) =>
    contains(polygon, at) &&
    borders.every((border, i) => {
      const own = away(border, at);
      return own <= -SAME || own >= radius - SAME / 10 || !facesIt(borders, i, at);
    });
  const near = neighboursOf(borders, most);
  const found: { at: At; radius: number }[] = [];
  near.forEach((others, i) => {
    others.forEach((j, n) => {
      for (const k of others.slice(n + 1)) {
        if (!near[j]?.includes(k)) continue;
        const [a, b, c] = [i, j, k].map((one) => defined(borders[one], 'border'));
        const at = a && b && c && equallyFar(a, b, c);
        const radius = at ? away(a, at) : 0;
        if (!at || radius <= SAME || radius > most || !isClear(at, radius)) continue;
        // Between two parallel strips there is a whole line of centers, and each end of it is found.
        const same = found.findIndex(
          (other) =>
            Math.abs(other.radius - radius) < SAME &&
            isClear(scale(add(other.at, at), 0.5), radius) &&
            (samePlace(other.at, at, 10 * SAME) ||
              !leaveRoom(closersAt(borders, scale(add(other.at, at), 0.5), radius))),
        );
        const other = found[same];
        if (!other) found.push({ at, radius });
        else if (!samePlace(other.at, at, 10 * SAME)) {
          found[same] = { at: scale(add(other.at, at), 0.5), radius };
        }
      }
    });
  });
  return found.flatMap(({ at, radius }) => {
    const closers = closersAt(borders, at, radius);
    // Where all strips around the gap meet, no order is right for them, also if the gap is still open beside it.
    return closers.length < sides.length && leaveRoom(closers) ? [] : [{ at, radius, closers }];
  });
}

function closersAt(borders: readonly GapBorder[], at: At, radius: number): readonly Closer[] {
  const touches = borders.filter(
    (border, i) => Math.abs(away(border, at) - radius) < 10 * SAME && facesIt(borders, i, at),
  );
  const closers: { side: number; touches: Border[] }[] = [];
  for (const touch of touches) {
    const last = closers.at(-1);
    if (last?.side === touch.side) last.touches.push(touch);
    else closers.push({ side: touch.side, touches: [touch] });
  }
  const [first, last] = [closers[0], closers.at(-1)];
  if (first && last && first !== last && first.side === last.side) {
    first.touches.unshift(...last.touches);
    closers.pop();
  }
  return closers;
}

/** How fast it gets farther from a strip in a direction, starting at the center. */
export const rateOf = ({ touches }: Closer, heading: At): number =>
  touches.slice(1).reduce(
    (rate, touch, i) => {
      const previous = defined(touches[i], 'touch');
      const own = dot(touch.inward, heading);
      // Where the strip bends into the gap, its corner is mitred, so the farther border counts.
      const pointsIn = dot(touch.inward, previous.along) > 0;
      return pointsIn ? Math.max(rate, own) : Math.min(rate, own);
    },
    dot(defined(touches[0], 'touch').inward, heading),
  );

/** Whether a circle that touches these strips can move away from all of them and get larger. */
function leaveRoom(closers: readonly Closer[]): boolean {
  // Between two directions along borders, no strip changes from getting farther to getting nearer.
  const full = 2 * Math.PI;
  const angles = closers
    .flatMap(({ touches }) => touches.map(({ along }) => Math.atan2(along.y, along.x)))
    .flatMap((angle) => [(angle + full) % full, (angle + 1.5 * full) % full])
    .sort((a, b) => a - b);
  return angles.some((angle, i) => {
    const next = angles[i + 1] ?? defined(angles[0], 'angle') + full;
    const middle = (angle + next) / 2;
    const heading: At = { x: Math.cos(middle), y: Math.sin(middle) };
    return next - angle > 1e-6 && closers.every((closer) => rateOf(closer, heading) > 0);
  });
}

/** For each border, the later ones that a circle of this size can touch together with it. */
function neighboursOf(borders: readonly Border[], most: number): readonly (readonly number[])[] {
  // Where a strip bends into the gap, its corner sticks out beyond the middle line.
  const tips = borders.map((own, i) => {
    const beside = [borders.at(i - 1), borders[(i + 1) % borders.length]];
    return Math.max(
      ...beside.map((other) => {
        const turned = other ? dot(own.inward, other.inward) : 1;
        return most * Math.sqrt(Math.max(0, (1 - turned) / Math.max(1e-6, 1 + turned)));
      }),
    );
  });
  return borders.map((own, i) =>
    borders.flatMap((other, j) =>
      j > i && distanceBetween(own.line, other.line) <= 2 * most + (tips[i] ?? 0) + (tips[j] ?? 0) ? [j] : [],
    ),
  );
}

function distanceBetween(a: Line<'group'>, b: Line<'group'>): number {
  if (intersect(a, b)) return 0;
  return Math.min(
    distanceToSegment(a[0], b),
    distanceToSegment(a[1], b),
    distanceToSegment(b[0], a),
    distanceToSegment(b[1], a),
  );
}

/** The point that is equally far from three lines, on their inner sides. */
function equallyFar(a: Border, b: Border, c: Border): At | null {
  const [p, q] = [subtract(a.inward, b.inward), subtract(a.inward, c.inward)];
  const det = cross(p, q);
  if (Math.abs(det) < 1e-9) return null;
  const own = dot(a.inward, a.line[0]);
  const [h, k] = [own - dot(b.inward, b.line[0]), own - dot(c.inward, c.line[0])];
  return { x: (h * q.y - k * p.y) / det, y: (p.x * k - q.x * h) / det };
}

/**
 * Whether a point is in the way of a border that moves inwards. Where a corner points into the gap, the strip has a
 * mitred corner, so both of its borders go on until they meet.
 */
function facesIt(borders: readonly Border[], i: number, at: At): boolean {
  const own = defined(borders[i], 'border');
  const isBefore = dot(subtract(at, own.line[0]), own.along) < 0;
  if (!isBefore && dot(subtract(at, own.line[1]), own.along) <= 0) return true;
  const other = defined(isBefore ? borders.at(i - 1) : borders[(i + 1) % borders.length], 'border');
  const pointsIn = dot(other.inward, own.along) * (isBefore ? 1 : -1) < 0;
  return pointsIn && away(own, at) >= away(other, at) - SAME;
}
