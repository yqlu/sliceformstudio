import { defined } from '../brand.ts';
import { wrap } from './integers.ts';
import {
  degreeOf,
  type RingOrder,
  type RingSize,
  type RingVector,
  type RotationStep,
  rotationStep,
} from './ring.ts';

/**
 * Far more than any tiling needs, and small enough that products of such numbers with those of a turn stay whole
 * numbers that JavaScript can represent.
 */
const MAX_COEFFICIENT = 2 ** 40;

const asVector = (reduced: readonly number[]) => reduced as RingVector;

/**
 * Sums of whole multiples of the powers of ζ = e^{iπ/Q}, without rounding. x points right and y down, so
 * multiplying by ζ turns a place in the same direction as `rotation` does.
 */
export class CyclotomicRing {
  readonly order: RingOrder;
  /** How many numbers a vector has. */
  readonly degree: number;
  readonly zero: RingVector;
  readonly #powers: readonly RingVector[];
  readonly #cosines: readonly number[];
  readonly #sines: readonly number[];

  /** Use ringOf, which makes each ring once. */
  constructor(order: RingOrder) {
    this.order = order;
    this.degree = degreeOf(order);
    this.zero = asVector(Array.from({ length: this.degree }, () => 0));
    this.#powers = powersOf(order, this.degree).map(asVector);
    const steps = this.zero.map((_, k) => (Math.PI * k) / order);
    this.#cosines = steps.map(Math.cos);
    this.#sines = steps.map(Math.sin);
  }

  /** ζ to any whole power, which is one unit edge in that direction. */
  power(exponent: number): RingVector {
    return defined(this.#powers[wrap(exponent, this.#powers.length)], 'power');
  }
  add(a: RingVector, b: RingVector): RingVector {
    return asVector(a.map((x, i) => x + (b[i] ?? 0)));
  }
  subtract(a: RingVector, b: RingVector): RingVector {
    return asVector(a.map((x, i) => x - (b[i] ?? 0)));
  }
  times(a: RingVector, factor: number): RingVector {
    // Adding 0 turns -0 into 0.
    return asVector(a.map((x) => x * factor + 0));
  }
  multiply(a: RingVector, b: RingVector): RingVector {
    return this.#sum(b, (i) => this.rotate(a, i));
  }
  /** Turns by a number of steps around the origin. */
  rotate(a: RingVector, step: number): RingVector {
    return step === 0 ? a : this.#sum(a, (i) => this.power(i + step));
  }
  /** Mirrors at the x axis. */
  conjugate(a: RingVector): RingVector {
    return this.#sum(a, (i) => this.power(-i));
  }
  equals(a: RingVector, b: RingVector): boolean {
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }
  value(a: RingVector): { readonly x: number; readonly y: number } {
    let x = 0;
    let y = 0;
    for (const [i, coefficient] of a.entries()) {
      x += coefficient * (this.#cosines[i] ?? 0);
      y += coefficient * (this.#sines[i] ?? 0);
    }
    return { x, y };
  }
  /** Whether numbers from outside are a place in this ring. */
  isVector(numbers: readonly number[]): numbers is RingVector {
    return (
      numbers.length === this.degree &&
      numbers.every((x) => Number.isInteger(x) && Math.abs(x) <= MAX_COEFFICIENT)
    );
  }

  /** Σ factors[i] · term(i) */
  #sum(factors: readonly number[], term: (i: number) => RingVector): RingVector {
    const total = this.zero.map(() => 0);
    for (const [i, factor] of factors.entries()) {
      if (factor === 0) continue;
      for (const [k, x] of term(i).entries()) total[k] = (total[k] ?? 0) + factor * x;
    }
    return asVector(total);
  }
}

const rings = new Map<RingOrder, CyclotomicRing>();

export function ringOf(order: RingOrder): CyclotomicRing {
  let ring = rings.get(order);
  if (!ring) {
    ring = new CyclotomicRing(order);
    rings.set(order, ring);
  }
  return ring;
}

/** The same place in a larger ring, see fitsInto. */
export function liftVector(vector: RingVector, from: RingSize, to: RingSize): RingVector {
  const ring = ringOf(to.order);
  const steps = to.order / from.order;
  const factor = to.denominator / from.denominator;
  return vector.reduce(
    (sum, x, i) => (x === 0 ? sum : ring.add(sum, ring.times(ring.power(i * steps), x * factor))),
    ring.zero,
  );
}

export const liftRotation = (step: RotationStep, from: RingSize, to: RingSize): RotationStep =>
  rotationStep(step * (to.order / from.order), to.order);

/** ζ⁰ to ζ^(2Q-1), each as a sum of the first `degree` powers. */
function powersOf(order: number, degree: number): readonly (readonly number[])[] {
  const polynomial = cyclotomicPolynomial(2 * order);
  let power: readonly number[] = Array.from({ length: degree }, (_, k) => (k === 0 ? 1 : 0));
  const powers = [power];
  while (powers.length < 2 * order) {
    // Multiplying by ζ moves every number up by one. What ζ^degree is comes from the polynomial, which is 0 at ζ.
    const top = power.at(-1) ?? 0;
    power = [0, ...power.slice(0, -1)].map((x, k) => x - top * (polynomial[k] ?? 0));
    powers.push(power);
  }
  return powers;
}

/** The polynomial with whole coefficients whose roots are the primitive n-th roots of 1. Lowest power first. */
function cyclotomicPolynomial(n: number): readonly number[] {
  // xⁿ - 1 is the product of these polynomials for all divisors of n.
  let rest: readonly number[] = [-1, ...Array.from({ length: n - 1 }, () => 0), 1];
  for (let divisor = 1; divisor < n; divisor++) {
    if (n % divisor === 0) rest = divide(rest, cyclotomicPolynomial(divisor));
  }
  return rest;
}

/** Divides by a polynomial that starts with 1 and leaves no remainder. */
function divide(polynomial: readonly number[], by: readonly number[]): readonly number[] {
  const rest = [...polynomial];
  const quotient: number[] = [];
  for (let k = polynomial.length - by.length; k >= 0; k--) {
    const factor = rest[k + by.length - 1] ?? 0;
    quotient.unshift(factor);
    by.forEach((x, i) => {
      rest[k + i] = (rest[k + i] ?? 0) - factor * x;
    });
  }
  return quotient;
}
