import { ringOf } from './cyclotomicRing.ts';
import { gcd } from './integers.ts';
import { lengthFromVector } from './length.ts';
import type { ExactLength, RingSize, RingVector } from './ring.ts';

/**
 * The lengths of one or two sides that close an outline. `sum` is where the other sides lead to together, and
 * `headings` says where the missing ones point, in steps of 180°/Q. null if no lengths would do, or if the two are
 * parallel, because then any number of lengths would. Lengths can come out negative.
 */
export function closingLengths(
  sum: RingVector,
  headings: readonly number[],
  size: RingSize,
): readonly ExactLength[] | null {
  const [first, second, ...more] = headings;
  if (first === undefined || more.length > 0) return null;
  const ring = ringOf(size.order);
  if (second === undefined) {
    const length = lengthFromVector(ring.times(ring.rotate(sum, -first), -1), size);
    return length && [length];
  }
  const lengths = [sideAcross(sum, first, second, size), sideAcross(sum, second, first, size)];
  const found = lengths.flatMap((length) => length ?? []);
  return found.length === 2 ? found : null;
}

/** The length of the side with this heading, if the other one takes up the rest. */
function sideAcross(
  sum: RingVector,
  heading: number,
  other: number,
  { order, denominator }: RingSize,
): ExactLength | null {
  // Seen from the other side, which then has no height, this one has to make up for the height of the sum. Heights are
  // a - ā, where ā is the mirror image of a. So with k steps between the two, the length is (s̄ - s) / (ζ^k - ζ^-k).
  const ring = ringOf(order);
  const between = heading - other;
  if (between % order === 0) return null;
  const turned = ring.rotate(sum, -other);
  const height = ring.subtract(ring.conjugate(turned), turned);
  // 1 / (ζ^k - ζ^-k) is ζ^k / (ω - 1) with ω = ζ^2k. And 1 / (ω - 1) is Σ j·ω^j / n, for j below n and ωⁿ = 1.
  const n = order / gcd(between, order);
  let inverse = ring.zero;
  for (let j = 1; j < n; j++) {
    inverse = ring.add(inverse, ring.times(ring.power((2 * j + 1) * between), j));
  }
  return lengthFromVector(ring.multiply(height, inverse), { order, denominator: denominator * n });
}
