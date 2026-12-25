import { lcm } from './integers.ts';
import { exactLength, lengthValue } from './length.ts';
import { type ExactLength, type PiFraction, piFraction } from './ring.ts';

/** A length that is easy to write down, as integer / den or as (integer + coeff · 2cos(angle)) / den. */
export interface SimpleLength {
  readonly value: ExactLength;
  readonly integer: number;
  readonly den: number;
  /** null for fractions. */
  readonly cosine: { readonly coeff: number; readonly angle: PiFraction } | null;
}

const FRACTIONS = Array.from({ length: 12 }, (_, i) => i + 1);
const COEFFICIENTS = [-3, -2, -1, 1, 2, 3];

/**
 * What could be meant by a number that is rounded or measured: of each form the one that is the nearest, however far away
 * that is. These are fractions, and whole and half multiples of 1 and of one cosine, such as the diagonals of regular
 * polygons. `order` is Q of the tile's angles, see cosinesFor.
 */
export function simpleLengths(near: number, order: number): readonly SimpleLength[] {
  const fractions = FRACTIONS.map((den): SimpleLength => {
    const integer = Math.round(near * den);
    return { value: exactLength(integer, [], den), integer, den, cosine: null };
  });
  const withCosine = cosinesFor(order).flatMap((angle) =>
    [1, 2].flatMap((den) =>
      COEFFICIENTS.map((coeff): SimpleLength => {
        const cosine = { coeff, angle };
        const integer = Math.round(near * den - lengthValue(exactLength(0, [cosine])));
        return { value: exactLength(integer, [cosine], den), integer, den, cosine };
      }),
    ),
  );
  return [...fractions, ...withCosine];
}

/**
 * The angles below 90 degrees whose cosines a length may need. The angles of a tile don't always tell: a rectangle can
 * be √2, φ or √3 long. Cosines of 60 degrees are whole numbers.
 */
function cosinesFor(order: number): readonly PiFraction[] {
  const orders = [1, 4, 5, 6].map((extra) => lcm(order, extra));
  const angles = orders.flatMap((q) =>
    Array.from({ length: Math.ceil(q / 2) - 1 }, (_, i) => piFraction(i + 1, q)),
  );
  return [...new Map(angles.map((angle) => [angle.num / angle.den, angle])).values()].filter(
    ({ den }) => den > 3,
  );
}
