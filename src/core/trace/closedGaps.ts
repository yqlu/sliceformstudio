import { defined } from '../brand.ts';
import { isFilled } from '../geometry/polygon.ts';
import type { Point } from '../geometry/space.ts';
import { add, dot, norm, scale, subtract } from '../geometry/vector.ts';
import { MITER_LIMIT, type Polyline, type Region } from './clipper.ts';
import type { Gap } from './gaps.ts';

type At = Point<'group'>;
/** Convex. */
type Area = readonly At[];

/** Who is on top in a part of the middle of a closed gap. */
export interface Share {
  /** Position of its side. */
  readonly side: number;
  readonly area: Area;
}

/** A number for each point of the plane: `x * at.x + y * at.y + c`. */
interface Linear {
  readonly x: number;
  readonly y: number;
  readonly c: number;
}

/** What is next to one straight part of the middle line of a strip, on one side of it. */
interface Cell {
  /** All of these are 0 or more there. */
  readonly within: readonly Linear[];
  /** How far it is to the middle line. */
  readonly away: Linear;
}

/** A part of the middle, and the strip that is the farthest away there. So that is the one that ends the nearest. */
interface Part {
  readonly area: Area;
  readonly farthest: number;
  readonly away: Linear;
}

/**
 * Around a gap, each strip passes over the next one, and the last one over the first. Where all of them overlap, no order is
 * right: each hides the next one, and nothing would be left but a hole.
 *
 * There, everything looks as if the strip that ends the nearest weren't there: the one after it is on top. Right beside that
 * area it is the same, because that strip has ended. So its borders can't be seen, and it grows from a single point while the
 * strips get wider. `lineOf` gives the middle line of the strip at a side, which can go on beyond it.
 */
export function sharesIn(gap: Gap, halfWidth: number, lineOf: (side: number) => Polyline): readonly Share[] {
  let known = middles.get(gap);
  if (!known || known.upTo < halfWidth) {
    const upTo = halfWidth * MORE;
    known = { upTo, parts: middleOf(gap, upTo, lineOf) };
    middles.set(gap, known);
  }
  return known.parts.flatMap(({ area, farthest, away }) => {
    const left = clip(area, [reaching(halfWidth, away)]);
    return left ? [{ side: (farthest + 1) % gap.sides.length, area: left }] : [];
  });
}

/** Which strip is the farthest away doesn't depend on their width, only how far the middle goes. So a slider needs this once. */
const middles = new WeakMap<Gap, { readonly upTo: number; readonly parts: readonly Part[] }>();
const MORE = 1.25;

/** 0 or more as far as a strip reaches. */
const reaching = (halfWidth: number, away: Linear): Linear => ({
  x: -away.x,
  y: -away.y,
  c: halfWidth - away.c,
});

function middleOf({ sides }: Gap, halfWidth: number, lineOf: (side: number) => Polyline): readonly Part[] {
  const lines = sides.map((_, side) => lineOf(side));
  const box = commonBox(lines, halfWidth);
  if (!box) return [];
  let parts: readonly Part[] = [{ area: box, farthest: -1, away: { x: 0, y: 0, c: -1 } }];
  for (const [side, line] of lines.entries()) {
    const cells = cellsAlong(line);
    parts = parts.flatMap((part) => withStrip(part, side, cells, halfWidth));
    if (parts.length === 0) return [];
  }
  return parts;
}

/** What another strip leaves of a part, and where that one is the farthest away. */
function withStrip(part: Part, side: number, cells: readonly Cell[], halfWidth: number): readonly Part[] {
  const near = cells.filter(({ within }) => clip(part.area, within));
  let farther: readonly Area[] = [part.area];
  for (const { within, away } of near) {
    farther = without(farther, [...within, minus(part.away, away)]);
    // Nearly always. The part stays in one piece then.
    if (farther.length === 0) return [part];
  }
  let nearer: readonly Area[] = [part.area];
  for (const area of farther) nearer = without(nearer, bordersOf(area));
  return [
    ...nearer.map((area) => ({ ...part, area })),
    ...near.flatMap(({ within, away }, i): readonly Part[] => {
      const inBand = [...within, reaching(halfWidth, away)];
      let own: readonly Area[] = farther.map((area) => clip(area, inBand)).filter((area) => area !== null);
      // Behind a bend, two straight parts can be beside the same point. The nearer one counts.
      near.forEach((other, k) => {
        if (k !== i && own.length > 0)
          own = without(own, [...other.within, shifted(minus(away, other.away), k < i ? 0 : -EDGE)]);
      });
      return own.map((area) => ({ area, farthest: side, away }));
    }),
  ];
}

const minus = (a: Linear, b: Linear): Linear => ({ x: a.x - b.x, y: a.y - b.y, c: a.c - b.c });
const shifted = (a: Linear, by: number): Linear => ({ ...a, c: a.c + by });

/** px. Areas beside each other overlap by this much, so that rounding leaves nothing between them. */
const SEAM = 0.001;
/** px. What is thinner is nothing. */
const EDGE = 4 * SEAM;

/** What is left of an area where all of these are 0 or more. null if that is nothing. */
function clip(area: Area, by: readonly Linear[]): Area | null {
  let left: readonly At[] = area;
  for (const { x, y, c } of by) {
    const values = left.map((at) => x * at.x + y * at.y + c + SEAM);
    let [least, most] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const value of values) {
      least = Math.min(least, value);
      most = Math.max(most, value);
    }
    if (most < EDGE) return null;
    if (least >= 0) continue;
    const kept: At[] = [];
    left.forEach((at, i) => {
      const k = i === 0 ? left.length - 1 : i - 1;
      const [own, before, from] = [values[i] ?? 0, values[k] ?? 0, left[k] ?? at];
      if (own < 0 !== before < 0) {
        const share = before / (before - own);
        kept.push({ x: from.x + (at.x - from.x) * share, y: from.y + (at.y - from.y) * share });
      }
      if (own >= 0) kept.push(at);
    });
    left = kept;
  }
  return left;
}

/** What is left of areas outside of where all of these are 0 or more. */
const without = (areas: readonly Area[], by: readonly Linear[]): readonly Area[] =>
  areas.flatMap((area) => {
    if (!clip(area, by)) return [area];
    const outside: Area[] = [];
    let inside: Area | null = area;
    for (const one of by) {
      if (!inside) break;
      const beyond = clip(inside, [{ x: -one.x, y: -one.y, c: -one.c }]);
      if (beyond) outside.push(beyond);
      inside = clip(inside, [one]);
    }
    return outside;
  });

/** 0 or more on the inner side of each border of an area. All areas go round the same way as the box that they are cut from. */
const bordersOf = (area: Area): readonly Linear[] =>
  area.flatMap((from, i) => {
    const way = subtract(defined(area[(i + 1) % area.length], 'corner'), from);
    const length = norm(way);
    if (length < SEAM) return [];
    const across = { x: -way.y / length, y: way.x / length };
    return [{ ...across, c: -dot(across, from) }];
  });

/** Whether anything of a region is inside of an area. */
export function showsIn(area: Area, region: Region): boolean {
  const borders = bordersOf(area).map(({ x, y, c }) => ({ x, y, c: c - EDGE }));
  const isInside = (from: At, to: At) => {
    let [start, end] = [0, 1];
    for (const { x, y, c } of borders) {
      const [a, b] = [x * from.x + y * from.y + c, x * to.x + y * to.y + c];
      if (a < 0 && b < 0) return false;
      if (a < 0) start = Math.max(start, a / (a - b));
      if (b < 0) end = Math.min(end, a / (a - b));
    }
    return start < end;
  };
  return (
    region.some((polygon) =>
      polygon.some((from, i) => isInside(from, defined(polygon[(i + 1) % polygon.length], 'corner'))),
    ) || isFilled(region, scale(area.reduce(add), 1 / area.length))
  );
}

/** Where the boxes around all of these strips overlap. null if they don't. */
function commonBox(lines: readonly Polyline[], halfWidth: number): Area | null {
  let [left, right] = [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
  let [top, bottom] = [left, right];
  for (const line of lines) {
    const [xs, ys] = [line.map(({ x }) => x), line.map(({ y }) => y)];
    const margin = halfWidth * longestMiter(line);
    left = Math.max(left, Math.min(...xs) - margin);
    right = Math.min(right, Math.max(...xs) + margin);
    top = Math.max(top, Math.min(...ys) - margin);
    bottom = Math.min(bottom, Math.max(...ys) + margin);
  }
  if (right - left < EDGE || bottom - top < EDGE) return null;
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

/** How far the outline of a strip gets from its middle line at the sharpest corner, in half widths. */
const longestMiter = (line: Polyline): number =>
  Math.max(
    1,
    ...line.slice(1, -1).map((at, i) => {
      const [before, after] = [
        subtract(at, defined(line[i], 'point')),
        subtract(defined(line[i + 2], 'point'), at),
      ];
      const turned = dot(before, after) / (norm(before) * norm(after));
      return Math.min(MITER_LIMIT, Math.sqrt(2 / Math.max(1e-9, 1 + turned)));
    }),
  );

function cellsAlong(line: Polyline): readonly Cell[] {
  const alongs = line.slice(1).map((to, i) => {
    const way = subtract(to, defined(line[i], 'point'));
    return scale(way, 1 / norm(way));
  });
  /** How far a point is beyond a corner, where the outline of the strip has its miter. */
  const beyond = (corner: number): Linear => {
    const at = defined(line[corner], 'corner');
    const [before, after] = [alongs[corner - 1], alongs[corner]];
    const way = before && after ? add(before, after) : defined(before ?? after, 'direction');
    const unit = scale(way, 1 / norm(way));
    return { x: unit.x, y: unit.y, c: -dot(unit, at) };
  };
  return alongs.flatMap((along, i) => {
    const [from, to] = [beyond(i), beyond(i + 1)];
    const at = defined(line[i], 'point');
    return [1, -1].map((turn): Cell => {
      const across = { x: -along.y * turn, y: along.x * turn };
      const away = { ...across, c: -dot(across, at) };
      return { within: [away, from, { x: -to.x, y: -to.y, c: -to.c }], away };
    });
  });
}
