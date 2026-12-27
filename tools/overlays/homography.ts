import { defined } from '../../src/core/brand.ts';

/** px, in the design or in a photo. */
export interface Place {
  readonly x: number;
  readonly y: number;
}

/**
 * Where a camera sees each place of something flat: rows of a 3 × 3 matrix, whose last number is 1.
 * x' = (a·x + b·y + c) / (g·x + h·y + 1) and y' = (d·x + e·y + f) / (g·x + h·y + 1)
 */
export type Homography = readonly [number, number, number, number, number, number, number, number, number];

/** How far away it is, in some unit. Behind the camera it isn't above 0. */
export const depthAt = ([, , , , , , g, h, i]: Homography, { x, y }: Place): number => g * x + h * y + i;

export function seen(matrix: Homography, place: Place): Place {
  const [a, b, c, d, e, f] = matrix;
  const { x, y } = place;
  const depth = depthAt(matrix, place);
  return { x: (a * x + b * y + c) / depth, y: (d * x + e * y + f) / depth };
}

/** A place has to be seen somewhere on a line: where x · across + y · down = distance. */
export interface Sighting {
  readonly place: Place;
  /** 1 long, and at a right angle to the line. */
  readonly across: number;
  readonly down: number;
  readonly distance: number;
  readonly weight: number;
}

/** For a place that is seen at another one, and not only on a line. */
export const sightingsAt = (place: Place, { x, y }: Place): readonly Sighting[] => [
  { place, across: 1, down: 0, distance: x, weight: 1 },
  { place, across: 0, down: 1, distance: y, weight: 1 },
];

/**
 * The one that fits best to at least eight sightings, by least squares. null if they don't say enough, for example because all
 * places are on one line. `depths` is one that is almost right: without it, places
 * that are far away count too much.
 */
export function homographyFrom(sightings: readonly Sighting[], depths?: Homography): Homography | null {
  // The numbers get too different to add them up exactly if places are in px.
  const size = Math.max(...sightings.flatMap(({ place: { x, y } }) => [Math.abs(x), Math.abs(y)]));
  const far = Math.max(...sightings.map(({ distance }) => Math.abs(distance)));
  const sums = Array.from({ length: 8 }, () => new Array<number>(8).fill(0));
  const results = new Array<number>(8).fill(0);
  for (const { place, across, down, distance, weight } of sightings) {
    const [x, y, to] = [place.x / size, place.y / size, distance / far];
    const row = [across * x, across * y, across, down * x, down * y, down, -to * x, -to * y];
    const share = weight / (depths ? depthAt(depths, place) ** 2 : 1);
    row.forEach((one, i) => {
      row.forEach((other, j) => {
        defined(sums[i], 'row')[j] = (sums[i]?.[j] ?? 0) + share * one * other;
      });
      results[i] = (results[i] ?? 0) + share * one * to;
    });
  }
  const solved = solve(sums, results);
  if (!solved) return null;
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = solved;
  const [turn, move] = [far / size, far];
  return [a * turn, b * turn, c * move, d * turn, e * turn, f * move, g / size, h / size, 1];
}

/** Gaussian elimination. null if there is no single solution. */
function solve(rows: readonly (readonly number[])[], results: readonly number[]): readonly number[] | null {
  const table = rows.map((row, i) => [...row, results[i] ?? 0]);
  const at = (row: number, column: number) => table[row]?.[column] ?? 0;
  for (let i = 0; i < table.length; i++) {
    let largest = i;
    for (let row = i + 1; row < table.length; row++) {
      if (Math.abs(at(row, i)) > Math.abs(at(largest, i))) largest = row;
    }
    const pivot = defined(table[largest], 'row');
    if (Math.abs(pivot[i] ?? 0) < 1e-12) return null;
    table[largest] = defined(table[i], 'row');
    table[i] = pivot;
    for (let row = 0; row < table.length; row++) {
      if (row === i) continue;
      const share = at(row, i) / (pivot[i] ?? 1);
      table[row] = defined(table[row], 'row').map((value, column) => value - share * (pivot[column] ?? 0));
    }
  }
  return table.map((row, i) => (row.at(-1) ?? 0) / (row[i] ?? 1));
}

/**
 * Which way down the paper goes from its upper edge, for every place in a photo, as a camera sees it that has this one in the
 * middle of its picture. The design lies flat, so this is the direction at a right angle to it.
 */
export function downwards(matrix: Homography, middle: Place): (at: Place) => Place {
  const [a, b, c, d, e, f, g, h, i] = matrix;
  const fromMiddle = [a - middle.x * g, b - middle.x * h, d - middle.y * g, e - middle.y * h] as const;
  const [ax, bx, ay, by] = fromMiddle;
  // Both directions of the design are equally long and at a right angle. That says how far away the camera's picture is.
  const [p, q] = [ax * bx + ay * by, ax * ax + ay * ay - bx * bx - by * by];
  const [r, s] = [g * h, g * g - h * h];
  const zoom = Math.sqrt(-(p * p + q * q) / (p * r + q * s));
  // Seen exactly from above, or from places that are too rough. People hold a camera upright.
  if (!Number.isFinite(zoom)) return () => ({ x: 0, y: 1 });
  const [ux, uy, vx, vy] = [ax / zoom, ay / zoom, bx / zoom, by / zoom];
  const normal = { x: uy * h - g * vy, y: g * vx - ux * h, z: ux * vy - uy * vx };
  const [mx, my] = [(c - middle.x * i) / zoom, (f - middle.y * i) / zoom];
  // Away from the camera
  const side = Math.sign(normal.x * mx + normal.y * my + normal.z * i);
  return ({ x, y }) => {
    const [across, down] = [
      side * (normal.x * zoom - normal.z * (x - middle.x)),
      side * (normal.y * zoom - normal.z * (y - middle.y)),
    ];
    const length = Math.hypot(across, down) || 1;
    return { x: across / length, y: down / length };
  };
}
