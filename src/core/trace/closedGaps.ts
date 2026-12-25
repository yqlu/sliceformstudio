import { defined } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { add, distance, dot, norm, samePlace, scale, subtract } from '../geometry/vector.ts';
import { intersect, type Polyline, type Region } from './clipper.ts';
import { away, type Border, bordersAlong, type Closer, centersOf, rateOf, turnOf } from './gapCenter.ts';
import type { Gap } from './gaps.ts';

type At = Point<'group'>;

/** Where the strip at a side of a gap is on top, or hidden, although it isn't so by its crossings. */
export interface Change {
  /** Position of the side. */
  readonly side: number;
  readonly region: Region;
}

export interface Changes {
  readonly gains: readonly Change[];
  readonly losses: readonly Change[];
}

/** The strip at a side of a gap. */
export interface Band {
  /** Its visible piece, as it is drawn if nothing passes over it. */
  readonly plain: Region;
  /** The middle line of the strip. It can go on where the piece ends under another strip. */
  readonly line: Polyline;
  /** All around that line, and a little wider. */
  readonly wider: Region;
}

/**
 * Around a gap, each strip passes over the next one, and the last one over the first. Once the gap has closed, no order
 * is right for all of them, and each would cut away another one's part of the middle.
 *
 * So lines from the point where the gap closed divide it, one towards each strip that closed it, and between two lines
 * the strip that passes over the other one is on top. A line runs where the two neighbours of its strip are equally far
 * away. That is where both of them end, so the border of a strip bends there. With four or more sides and strips that are
 * much too wide for a gap, it can jump by a few px.
 */
export function changesIn({ sides }: Gap, halfWidth: number, bandOf: (side: number) => Band): Changes {
  const lines = sides.map(({ line }) => line);
  const gains: Change[] = [];
  const losses: Change[] = [];
  for (const center of centersOf(lines, halfWidth)) {
    const reach = 4 * halfWidth;
    const { closers } = center;
    // Two strips that only touch don't cut each other.
    if (closers.length < 3) continue;
    const dividers = closers.map((closer, k) => {
      const before = defined(closers.at(k - 1), 'neighbour');
      const after = defined(closers[(k + 1) % closers.length], 'neighbour');
      const start = startOfDivider(closer, before, after, center.at);
      const courses = start.between.map(({ side, touch }) => courseAlong(bandOf(side).line, touch));
      return dividerFrom(center.at, start.heading, courses, reach);
    });
    closers.forEach((closer, k) => {
      const next = defined(closers[(k + 1) % closers.length], 'closer');
      const [own, following] = [dividers[k], dividers[(k + 1) % dividers.length]];
      const [from, to] = turnOf(lines) === 1 ? [own, following] : [following, own];
      const part = partBetween(center.at, defined(from, 'line'), defined(to, 'line'), reach);
      const inPart = intersect([part], bandOf(closer.side).plain);
      const inMiddle = (regions: Region): Region =>
        regions.filter((region) => region.some((point) => samePlace(point, center.at, NEAR)));
      const others = closers.filter((other) => other !== closer);
      /** Where another one would be on top or beside it, if the gap hadn't closed. */
      const against = others.flatMap((other): Region => {
        const reached = bandOf(other.side).wider;
        if (other === next) return [];
        // It is right to pass over this one, except where the next one gets in between.
        const passesOverThis = (other.side + 1) % sides.length === closer.side;
        return passesOverThis ? intersect(reached, bandOf(next.side).wider) : reached;
      });
      const middle = inMiddle(intersect(inPart, against));
      if (middle.length === 0) return;
      gains.push({ side: closer.side, region: middle });
      // The one after it is always cut where it passes over. In a gap with three sides, that one cuts the third.
      if (sides.length === 3) return;
      const cutAnyway = (closer.side + 1) % sides.length;
      for (const { side } of others) if (side !== cutAnyway) losses.push({ side, region: middle });
    });
  }
  return { gains, losses };
}

/** px. Enough for what rounding does to the point where a gap closes. */
const NEAR = 0.01;

/**
 * Which way it is from the center to a strip, on the line that is equally far from its two neighbours, and which borders of
 * those count there. Where a circle touches both borders next to a bend, only one of them does.
 */
function startOfDivider(closer: Closer, before: Closer, after: Closer, center: At) {
  const ways = before.touches.flatMap((p) =>
    after.touches.flatMap((q) => {
      const apart = subtract(p.inward, q.inward);
      if (norm(apart) < 1e-6) return [];
      const line: At = scale({ x: -apart.y, y: apart.x }, 1 / norm(apart));
      return [line, scale(line, -1)].map((heading) => {
        const own = dot(p.inward, heading);
        const isRight =
          Math.abs(rateOf(before, heading) - own) < 1e-6 && Math.abs(rateOf(after, heading) - own) < 1e-6;
        return { heading, between: [p, q], nearer: isRight ? own - rateOf(closer, heading) : -Infinity };
      });
    }),
  );
  const best = ways.reduce<(typeof ways)[number] | null>(
    (most, way) => (way.nearer > (most?.nearer ?? 0) ? way : most),
    null,
  );
  const [p, q] = best?.between ?? [before.touches.at(-1), after.touches[0]];
  return {
    heading: best?.heading ?? subtract(middleOfTouch(closer.touches, center), center),
    between: [
      { side: before.side, touch: defined(p, 'touch') },
      { side: after.side, touch: defined(q, 'touch') },
    ],
  };
}

function middleOfTouch(touches: readonly Border[], at: At): At {
  const feet = [touches[0], touches.at(-1)].map((touch) => {
    const { line, along } = defined(touch, 'touch');
    const t = Math.max(0, Math.min(distance(...line), dot(subtract(at, line[0]), along)));
    return add(line[0], scale(along, t));
  });
  return scale(feet.reduce(add), 1 / feet.length);
}

/** All straight parts of a strip with their insides towards the gap, and which one a circle in the gap touches. */
interface Course {
  readonly borders: readonly Border[];
  readonly at: number;
}

function courseAlong(line: Polyline, touch: Border): Course {
  const isSame = (a: At, b: At) => samePlace(a, b, NEAR);
  for (const points of [line, line.toReversed()]) {
    const at = points.findIndex((point, i) => {
      const next = points[i + 1];
      return next && isSame(point, touch.line[0]) && isSame(next, touch.line[1]);
    });
    if (at < 0) continue;
    const [borders, turned] = [bordersAlong(points, 1), bordersAlong(points, -1)];
    const isInward = dot(defined(borders[at], 'border').inward, touch.inward) > 0;
    return { borders: isInward ? borders : turned, at };
  }
  return { borders: [touch], at: 0 };
}

/**
 * From a point as far as `reach`, always equally far from two strips. It starts in the direction \`towards\`, and bends
 * where one of them does.
 */
function dividerFrom(from: At, towards: At, between: readonly Course[], reach: number): Polyline {
  const points: At[] = [];
  let [at, heading, left] = [from, scale(towards, 1 / norm(towards)), reach];
  let courses = between;
  for (let bends = 0; left > 0 && bends < MOST_BENDS; bends += 1) {
    const [p, q] = courses.map((course) => defined(course.borders[course.at], 'border'));
    const apart = subtract(defined(p, 'border').inward, defined(q, 'border').inward);
    if (norm(apart) > 1e-6) {
      const line: At = scale({ x: -apart.y, y: apart.x }, 1 / norm(apart));
      heading = scale(line, dot(line, heading) < 0 ? -1 : 1);
    }
    const bend = nextBend(at, heading, courses, left);
    at = add(at, scale(heading, bend?.after ?? left));
    points.push(at);
    left -= bend?.after ?? left;
    if (bend)
      courses = courses.with(bend.course, { ...defined(courses[bend.course], 'course'), at: bend.to });
  }
  return points;
}

const MOST_BENDS = 8;

/** Where another part of one of the strips becomes the one that counts. */
function nextBend(from: At, heading: At, courses: readonly Course[], within: number) {
  const bends = courses.flatMap(({ borders, at }, course) => {
    const own = defined(borders[at], 'border');
    return [at - 1, at + 1].flatMap((to) => {
      const other = borders[to];
      if (!other) return [];
      const closing = dot(heading, subtract(own.inward, other.inward));
      const after = (away(other, from) - away(own, from)) / closing;
      return after > NEAR && after < within ? [{ after, course, to }] : [];
    });
  });
  return bends.reduce<(typeof bends)[number] | null>(
    (first, bend) => (first && first.after <= bend.after ? first : bend),
    null,
  );
}

/** What is between two lines from a point, up to about `reach` away. */
function partBetween(center: At, from: Polyline, to: Polyline, reach: number): Polyline {
  const angleOf = (line: Polyline) => {
    const end = subtract(defined(line.at(-1), 'end'), center);
    return Math.atan2(end.y, end.x);
  };
  const full = 2 * Math.PI;
  const [start, end] = [angleOf(from), angleOf(to)];
  const turn = (((end - start) % full) + full) % full;
  const steps = Math.ceil(turn) + 1;
  const arc = Array.from({ length: steps - 1 }, (_, i): At => {
    const angle = start + (turn * (i + 1)) / steps;
    return add(center, { x: 1.2 * reach * Math.cos(angle), y: 1.2 * reach * Math.sin(angle) });
  });
  return [center, ...from, ...arc, ...to.toReversed()];
}
