import { defined } from '../brand.ts';
import { ringOf } from './cyclotomicRing.ts';
import { gcd } from './integers.ts';
import { lengthFromVector } from './length.ts';
import {
  commonSize,
  type ExactLength,
  type PiFraction,
  piFraction,
  type RingOrder,
  ringSize,
} from './ring.ts';

/**
 * A sum of fractions and cosines of fractions of a turn, such as φ, √2 or 1/√3. Its numbers can be as large as they
 * need to be, so nothing is ever rounded. Functions that return null do so where a ring would be too large.
 */
export interface ExactNumber {
  readonly order: RingOrder;
  /** How many of each power of ζ = e^{iπ/Q}, over the denominator. In lowest terms. */
  readonly powers: readonly bigint[];
  /** Above 0. */
  readonly denominator: bigint;
}

/** How many of which power of ζ. */
type Term = readonly [factor: bigint, power: number];

/** The greatest one, or 0 if both are 0. */
function commonDivisor(a: bigint, b: bigint): bigint {
  let [divisor, rest] = [a, b];
  while (rest !== 0n) [divisor, rest] = [rest, divisor % rest];
  return divisor < 0n ? -divisor : divisor;
}

function sum(terms: readonly Term[], denominator: bigint, order: RingOrder): ExactNumber {
  const ring = ringOf(order);
  const powers = ring.zero.map(() => 0n);
  for (const [factor, power] of terms) {
    if (factor === 0n) continue;
    for (const [i, x] of ring.power(power).entries()) {
      if (x !== 0) powers[i] = (powers[i] ?? 0n) + factor * BigInt(x);
    }
  }
  const divisor = powers.reduce(commonDivisor, denominator) * (denominator < 0n ? -1n : 1n);
  return { order, powers: powers.map((x) => x / divisor), denominator: denominator / divisor };
}

/** In a ring that contains this one. */
const termsOf = ({ powers, order }: ExactNumber, larger: RingOrder): readonly Term[] =>
  powers.map((factor, i) => [factor, (i * larger) / order]);

const FRACTIONS = defined(ringSize(1, 1), 'ring of order 1').order;

/** The denominator must not be 0. */
export const fraction = (num: bigint, den: bigint): ExactNumber => sum([[num, 0]], den, FRACTIONS);

const ONE = fraction(1n, 1n);

export function twiceCosine({ num, den }: PiFraction): ExactNumber | null {
  const size = ringSize(den, 1);
  const terms: readonly Term[] = [
    [1n, num],
    [1n, -num],
  ];
  return size && sum(terms, 1n, size.order);
}

const commonOrder = (a: ExactNumber, b: ExactNumber): RingOrder | null =>
  commonSize([ringSize(a.order, 1), ringSize(b.order, 1)])?.order ?? null;

export function add(a: ExactNumber, b: ExactNumber): ExactNumber | null {
  const order = commonOrder(a, b);
  if (!order) return null;
  const scaled = (x: ExactNumber, by: bigint) =>
    termsOf(x, order).map(([factor, power]): Term => [factor * by, power]);
  return sum(
    [...scaled(a, b.denominator), ...scaled(b, a.denominator)],
    a.denominator * b.denominator,
    order,
  );
}

export function multiply(a: ExactNumber, b: ExactNumber): ExactNumber | null {
  const order = commonOrder(a, b);
  if (!order) return null;
  const others = termsOf(b, order);
  const terms = termsOf(a, order).flatMap(([x, i]) => others.map(([y, k]): Term => [x * y, i + k]));
  return sum(terms, a.denominator * b.denominator, order);
}

export const negate = (a: ExactNumber): ExactNumber => ({ ...a, powers: a.powers.map((x) => -x) });

export const isZero = ({ powers }: ExactNumber): boolean => powers.every((x) => x === 0n);

/** null for numbers with a cosine in them that isn't a fraction. */
export function asFraction({ powers, denominator }: ExactNumber): readonly [bigint, bigint] | null {
  const [whole = 0n, ...others] = powers;
  return others.every((x) => x === 0n) ? [whole, denominator] : null;
}

/** 1 / a. The number must not be 0. */
export function reciprocal(a: ExactNumber): ExactNumber | null {
  // With another power ζ^k in place of ζ, the number becomes one of its conjugates. The product of all of them is a
  // fraction, so the product of the others is 1/a times that. As the number is real, ζ^k and ζ^-k give the same.
  let others: ExactNumber | null = ONE;
  for (let k = 2; k < a.order; k++) {
    if (gcd(k, 2 * a.order) !== 1) continue;
    const terms = termsOf(a, a.order).map(([factor, power]): Term => [factor, power * k]);
    others = others && multiply(others, sum(terms, a.denominator, a.order));
  }
  const all = others && multiply(a, others);
  const [num, den] = (all && asFraction(all)) ?? [0n, 1n];
  return others && num !== 0n ? multiply(others, fraction(den, num)) : null;
}

/** Larger prime factors would need a ring that is too large. */
const MAX_FACTOR = 1000n;

/** Only of fractions that aren't negative. Most other roots, such as √φ, can't be written with cosines. */
export function squareRoot(a: ExactNumber): ExactNumber | null {
  const [num, den] = asFraction(a) ?? [-1n, 1n];
  if (num === 0n) return a;
  if (num < 0n) return null;
  let rest = num * den;
  let root: ExactNumber | null = fraction(1n, den);
  for (let factor = 2n; rest > 1n && factor < MAX_FACTOR; factor++) {
    while (rest % factor ** 2n === 0n) {
      rest /= factor ** 2n;
      root = root && multiply(root, fraction(factor, 1n));
    }
    if (rest % factor !== 0n) continue;
    rest /= factor;
    const next = rootOfPrime(Number(factor));
    root = root && next && multiply(root, next);
  }
  return rest === 1n ? root : null;
}

function rootOfPrime(prime: number): ExactNumber | null {
  if (prime === 2) return twiceCosine(piFraction(1, 4));
  // Gauss: Σ ±2cos(k · 360°/p) for k < p/2, with + if k is a square modulo p, is √p. If p leaves 3 when divided by 4,
  // it takes sines instead, which are cosines of 90° less.
  const squares = new Set(Array.from({ length: prime }, (_, k) => k ** 2 % prime));
  const shift = prime % 4 === 3 ? prime : 0;
  let root: ExactNumber | null = fraction(0n, 1n);
  for (let k = 1; k < prime / 2; k++) {
    const cosine = twiceCosine(piFraction(4 * k - shift, 2 * prime));
    root = root && cosine && add(root, squares.has(k) ? cosine : negate(cosine));
  }
  return root;
}

/** null if it takes numbers that are too large for a length. */
export function asLength({ order, powers, denominator }: ExactNumber): ExactLength | null {
  const size = ringSize(order, Number(denominator));
  const vector = powers.map(Number);
  return size && ringOf(order).isVector(vector) ? lengthFromVector(vector, size) : null;
}

/** The angle of so many degrees. null if it isn't a fraction of 180 degrees that a ring could contain. */
export function asAngle(degrees: ExactNumber): PiFraction | null {
  const [num, den] = asFraction(degrees) ?? [0n, 0n];
  if (den === 0n) return null;
  const divisor = commonDivisor(num, den * 180n);
  const angle = { num: Number(num / divisor), den: Number((den * 180n) / divisor) };
  return Number.isSafeInteger(angle.num) && ringSize(angle.den, 1) ? angle : null;
}
