/** One edge unit, in px. */
export const EDGE_UNIT = 50;

/**
 * How close two values must be to count as the same. The legacy app's matching of edges, strands and
 * crossings depends on these exact values.
 */
export const TOLERANCE = {
  /** px */
  position: 1,
  /** radians */
  angle: 0.01,
  /** fraction of an edge */
  proportion: 0.001,
  /** edge units: how far a typed polygon may miss closing, which is 2.5 px */
  closing: 0.05,
  /**
   * px², twice the area of the triangle spanned by two segments that count as collinear. The legacy app means
   * to use 0.01, but misspells the name of that setting and gets its tolerance for px.
   */
  collinear: 1,
} as const;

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
