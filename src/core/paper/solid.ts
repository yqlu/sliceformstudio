import { SAME_CORNER } from '../tolerances.ts';
import type { PaperStrip } from './paperStrips.ts';
import { inSpace, mitered, runsOf } from './shape.ts';

/** A piece of paper as a closed body: x to the right, y to the top of the design, z up from the table, in px of the design. */
export interface Solid {
  readonly corners: readonly (readonly [x: number, y: number, z: number])[];
  /** By the numbers of their corners, which go around to the left if someone looks at the face from outside */
  readonly faces: readonly (readonly number[])[];
}

export interface SolidShape {
  readonly thickness: number;
  /** How wide slits are */
  readonly slit: number;
  readonly height: number;
  /** How far above the table its lower edge is */
  readonly lift: number;
}

interface Station {
  readonly x: number;
  readonly y: number;
  /** To its left side, as long as half of the thickness, and longer at bends */
  readonly ox: number;
  readonly oy: number;
  readonly s: number;
}
/** Whether there is paper in the lower half and in the upper one */
type Halves = readonly [boolean, boolean];
const NOTHING: Halves = [false, false];

/**
 * The strip with its slits, with no more faces than it needs, so that somebody can go on with it in a program for 3D. What the graphics
 * card draws has about fifty times as many, only for its light.
 */
export function solidOf(strip: PaperStrip, shape: SolidShape): Solid {
  const corners: (readonly [number, number, number])[] = [];
  const faces: number[][] = [];
  for (const run of runsOf(strip)) addRun(run, shape, corners, faces);
  // Slits that end where others begin leave corners without a face.
  const used = [...new Set(faces.flat())].sort((a, b) => a - b);
  const numbers = new Map(used.map((old, i) => [old, i]));
  return {
    corners: used.map((old) => corners[old] ?? [0, 0, 0]),
    faces: faces.map((face) => face.map((corner) => numbers.get(corner) ?? 0)),
  };
}

function addRun(
  run: PaperStrip,
  { thickness, slit, height, lift }: SolidShape,
  corners: (readonly [number, number, number])[],
  faces: number[][],
): void {
  const nodes = inSpace(run);
  if (nodes.length < 2) return;
  const lengths = nodes.slice(1).map((to, i) => {
    const from = nodes[i] ?? to;
    return Math.hypot(to.x - from.x, to.y - from.y);
  });
  const along = [0];
  for (const length of lengths) along.push((along.at(-1) ?? 0) + length);
  const total = along.at(-1) ?? 0;
  const gaps = nodes.flatMap(({ cut }, i) =>
    cut ? [{ from: (along[i] ?? 0) - slit / 2, to: (along[i] ?? 0) + slit / 2, over: cut.over }] : [],
  );
  const stops = [...along, ...gaps.flatMap(({ from, to }) => [from, to])]
    .filter((s) => s >= 0 && s <= total)
    .sort((a, b) => a - b)
    .filter((s, i, all) => i === 0 || s - (all[i - 1] ?? 0) > SAME_CORNER);
  const normal = (part: number): readonly [number, number] => {
    const [from, to] = [nodes[part], nodes[part + 1]];
    const length = lengths[part] || 1;
    return from && to ? [-(to.y - from.y) / length, (to.x - from.x) / length] : [0, 1];
  };
  const stations = stops.map((s): Station => {
    // The part that ends here or goes on past here, and the one that begins here
    let part = lengths.findIndex((_, i) => s <= (along[i + 1] ?? 0) + SAME_CORNER);
    if (part < 0) part = lengths.length - 1;
    const isBend = part + 1 < lengths.length && Math.abs((along[part + 1] ?? 0) - s) <= SAME_CORNER;
    const [nx, ny] = normal(part);
    const [ox, oy] = isBend ? mitered(nx, ny, ...normal(part + 1)) : [nx, ny];
    const [from, to] = [nodes[part], nodes[part + 1]];
    const share = lengths[part] ? (s - (along[part] ?? 0)) / (lengths[part] ?? 1) : 0;
    return {
      x: (from?.x ?? 0) + ((to?.x ?? 0) - (from?.x ?? 0)) * share,
      y: (from?.y ?? 0) + ((to?.y ?? 0) - (from?.y ?? 0)) * share,
      ox: (ox * thickness) / 2,
      oy: (oy * thickness) / 2,
      s,
    };
  });
  // A closed one begins and ends at the same place, in the middle of a straight part.
  const isRing = run.closed;
  const count = isRing ? stations.length - 1 : stations.length;
  const first = corners.length;
  for (const { x, y, ox, oy } of stations.slice(0, count)) {
    for (const side of [1, -1]) {
      for (const level of [0, 0.5, 1]) corners.push([x + side * ox, y + side * oy, lift + level * height]);
    }
  }
  const corner = (station: number, side: 0 | 1, level: 0 | 1 | 2) =>
    first + (station % count) * 6 + side * 3 + level;
  const parts = stations.slice(1).map((to, i): Halves => {
    const middle = ((stations[i]?.s ?? 0) + to.s) / 2;
    const cuts = gaps.filter(({ from, to: end }) => middle > from && middle < end);
    return [!cuts.some(({ over }) => over), !cuts.some(({ over }) => !over)];
  });
  parts.forEach(([lower, upper], a) => {
    const b = a + 1;
    const across = (level: 0 | 1 | 2, isUp: boolean) => {
      const face = [corner(a, 1, level), corner(b, 1, level), corner(b, 0, level), corner(a, 0, level)];
      faces.push(isUp ? face : face.reverse());
    };
    for (const [isThere, low, high] of [
      [lower, 0, 1],
      [upper, 1, 2],
    ] as const) {
      if (!isThere) continue;
      faces.push([corner(a, 1, low), corner(b, 1, low), corner(b, 1, high), corner(a, 1, high)]);
      faces.push([corner(a, 0, high), corner(b, 0, high), corner(b, 0, low), corner(a, 0, low)]);
    }
    if (lower) across(0, false);
    if (upper) across(2, true);
    if (lower !== upper) across(1, lower);
  });
  // The cut edges, where paper begins or ends
  const last = parts.length;
  for (let station = 0; station <= (isRing ? last - 1 : last); station++) {
    const before = parts[station - 1] ?? (isRing ? parts[last - 1] : undefined) ?? NOTHING;
    const after = parts[station] ?? NOTHING;
    for (const [half, low, high] of [
      [0, 0, 1],
      [1, 1, 2],
    ] as const) {
      if (before[half] === after[half]) continue;
      const face = [
        corner(station, 0, low),
        corner(station, 1, low),
        corner(station, 1, high),
        corner(station, 0, high),
      ];
      faces.push(after[half] ? face : face.reverse());
    }
  }
}
