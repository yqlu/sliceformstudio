/** One edge unit, in px. */
export const EDGE_UNIT = 50;

export const near = (a: number, b: number, tolerance: number): boolean => Math.abs(a - b) < tolerance;

export function roundTo(x: number, digits: number): number {
  const k = 10 ** digits;
  return Math.round(x * k) / k;
}

/** Coordinates, lengths and angles are kept to 6 decimals, which hides noise in the last bits. */
export const round6 = (x: number): number => roundTo(x, 6);

export const toRadians = (degrees: number): number => (degrees / 180) * Math.PI;

/** Like lodash's sortBy: ascending, NaN last, and equal keys keep their order. */
export function sortedBy<T>(items: readonly T[], key: (item: T) => number): T[] {
  // A strand that starts with a piece of length 0 has NaN as its angle.
  const goesLast = (item: T) => (Number.isNaN(key(item)) ? 1 : 0);
  return [...items].sort((a, b) => goesLast(a) - goesLast(b) || key(a) - key(b));
}
