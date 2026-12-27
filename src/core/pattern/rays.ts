import { defined, type EdgeIndex, radians } from '../brand.ts';
import { apply, type Point, rotation } from '../geometry/space.ts';
import {
  add,
  alongEdge,
  angleBetween,
  cross,
  direction,
  distance,
  type Line,
  norm,
  scale,
  subtract,
} from '../geometry/vector.ts';
import type { SpecEnd, StrandSpec } from '../model/tile.ts';
import { PRESET } from '../tolerances.ts';

/** Half a strand: it enters the tile at an edge and goes on until it meets another ray. */
export interface Ray {
  readonly edge: EdgeIndex;
  readonly proportion: number;
  /** Radians from the edge's normal. */
  readonly turn: number;
  readonly from: Point<'tile'>;
  /** A pixel along the ray. */
  readonly to: Point<'tile'>;
  /** Unit vector. Not computed as `to - from`, which would lose the last digits. */
  readonly heading: Point<'tile'>;
}

export function rayFrom(line: Line<'tile'>, edge: EdgeIndex, turn: number, proportion: number): Ray {
  const along = direction(line);
  const normal = { x: -along.y, y: along.x };
  const length = norm(normal);
  // Turns the other way than `rotation` does, so a positive turn leans towards the edge's second end.
  const heading = apply(rotation<'tile'>(-turn), { x: normal.x / length, y: normal.y / length });
  const from = alongEdge(line, proportion);
  return { edge, proportion, turn, from, to: add(from, heading), heading };
}

interface Pair {
  readonly rays: readonly [Ray, Ray];
  /** Where the rays meet. Empty when they lie on one line. */
  readonly corners: readonly Point<'tile'>[];
  /** The ray that the other one leads to the start of. The strand bends there, right at the edge. */
  readonly bendsInto?: Ray;
  /** What both rays measure together, in whole px. */
  readonly length: number;
  /** Radians between the rays, to one decimal. */
  readonly angle: number;
}

/**
 * px. The angles of strands at an edge are rounded, by some 0.0005 radians. So parallel rays from a neighbour's
 * strands seem to meet after all, but always farther away than this.
 */
const TOO_FAR = 10_000;

/**
 * Joins rays two by two into strands, shortest first, and so that none is left over. null when that is
 * impossible. A strand starts at the edge with the lower number.
 *
 * Symmetric tiles have many pairs of the same length. Lengths and angles are rounded so that these are really
 * equal, and then the order of the rays decides which ones are chosen and how the strands are numbered.
 *
 * In tiles with simple angles, a ray often leads exactly to where another one starts, for example at 36 degrees in a
 * triangle with angles of 72, 72 and 36. `rounding` is how many px it can miss by then.
 */
export function pairRays(
  rays: readonly Ray[],
  rounding: number = PRESET.place,
): readonly StrandSpec[] | null {
  // A pair has one ray that leans to each side, so without as many of both it can't work out. Finding that out by
  // trying took half a minute for an 18-sided tile.
  const leaning = (side: 1 | -1) => rays.filter(({ turn }) => turn * side > 0).length;
  if (leaning(1) * 2 !== rays.length || leaning(-1) * 2 !== rays.length) return null;
  // Shortest first, then the widest angle, then the last ones found.
  const candidates = possiblePairs(rays, rounding)
    .reverse()
    .sort((a, b) => a.length - b.length || b.angle - a.angle);
  const chosen = choosePairs(candidates, rays.length / 2);
  return (
    chosen?.map(({ rays: [first, second], corners, bendsInto }) => ({
      start: endOn(first, bendsInto),
      end: endOn(second, bendsInto),
      path: { kind: 'absolute', points: corners },
    })) ?? null
  );
}

const endOn = (ray: Ray, bendsInto: Ray | undefined): SpecEnd => ({
  edge: ray.edge,
  proportion: ray.proportion,
  ...(ray === bendsInto ? { angle: radians(Math.PI / 2 - ray.turn) } : {}),
});

function possiblePairs(rays: readonly Ray[], rounding: number): Pair[] {
  return rays.flatMap((first) =>
    rays.flatMap((second): Pair[] => {
      // Only rays that lean to opposite sides are paired. Rays at right angles to their edge never are.
      if (first.edge >= second.edge || first.turn * second.turn >= 0) return [];
      const pair = joinRays(first, second, rounding);
      return pair ? [pair] : [];
    }),
  );
}

function joinRays(first: Ray, second: Ray, rounding: number): Pair | null {
  const rays = [first, second] as const;
  const angle = Number(
    angleBetween(subtract(first.to, first.from), subtract(second.to, second.from)).toFixed(1),
  );
  const det = cross(first.heading, second.heading);
  if (Math.abs(det) <= PRESET.sine) {
    // On one line, in whichever direction they point.
    const apart = cross(first.heading, subtract(second.to, first.from));
    // Written so that NaN is refused as well.
    if (!(Math.abs(apart) < PRESET.sine)) return null;
    return { rays, corners: [], length: Math.round(distance(first.from, second.from)), angle };
  }
  const between = subtract(first.from, second.from);
  const firstLength = cross(subtract(second.to, second.from), between) / det;
  const secondLength = cross(subtract(first.to, first.from), between) / det;
  const [shorter, longer] = [Math.min(firstLength, secondLength), Math.max(firstLength, secondLength)];
  // Written so that NaN is refused as well.
  if (!(shorter > -rounding && longer > rounding) || longer > TOO_FAR) return null;
  const length = Math.round(firstLength + secondLength);
  if (shorter < rounding) {
    return { rays, corners: [], bendsInto: shorter === firstLength ? first : second, length, angle };
  }
  return { rays, corners: [add(first.from, scale(first.heading, firstLength))], length, angle };
}

/**
 * Always starts with a pair of the shortest length left, but tries each of those if the rest won't fit. One that was tried isn't
 * offered again, as in the legacy app. Otherwise saved designs would get other strands.
 */
function choosePairs(candidates: readonly Pair[], needed: number): readonly Pair[] | null {
  if (needed === 0) return [];
  for (const [i, head] of candidates.entries()) {
    if (head.length > defined(candidates[0], 'shortest pair').length) break;
    const rest = candidates.slice(i).filter(({ rays }) => !rays.some((ray) => head.rays.includes(ray)));
    if (rest.length < needed - 1) continue;
    const others = choosePairs(rest, needed - 1);
    if (others) return [head, ...others];
  }
  return null;
}
