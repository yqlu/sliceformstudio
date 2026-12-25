import { lcm } from './integers.ts';
import { exactLength, lengthValue } from './length.ts';
import { type ExactLength, type PiFraction, piFraction } from './ring.ts';

/** A length that is easy to write down, as integer / den or as (integer + coeff · 2cos(angle)) / den. */
export interface SimpleLength {
  readonly value: ExactLength;
  readonly integer: number;
  readonly den: number;
  /** null for fractions. */
  readonly cosine: Cosine | null;
}
interface Cosine {
  readonly coeff: number;
  readonly angle: PiFraction;
}

/**
 * What could be meant by a number that is rounded or measured, and off by less than `reach`. These are fractions, and
 * whole and half multiples of 1 and of one cosine, such as the diagonals of regular polygons. `order` is Q of the tile's
 * angles, see cosinesFor.
 */
export function simpleLengths(near: number, order: number, reach: number): readonly SimpleLength[] {
  return formsFor(order).flatMap(({ den, cosine, part }) => {
    const integer = Math.round(near * den - part);
    if (Math.abs((integer + part) / den - near) >= reach) return [];
    return [{ value: exactLength(integer, cosine ? [cosine] : [], den), integer, den, cosine }];
  });
}

/** A simple length without its integer. */
interface Form extends Pick<SimpleLength, 'den' | 'cosine'> {
  /** The value of coeff · 2cos(angle). */
  readonly part: number;
}

const FRACTIONS = Array.from({ length: 12 }, (_, i): Form => ({ den: i + 1, cosine: null, part: 0 }));
const COEFFICIENTS = [-3, -2, -1, 1, 2, 3];

const forms = new Map<number, readonly Form[]>();

/** Up to 1,000 of them, so they are only listed once for each order. */
function formsFor(order: number): readonly Form[] {
  const known = forms.get(order);
  if (known) return known;
  const withCosine = cosinesFor(order).flatMap((angle) =>
    [1, 2].flatMap((den) =>
      COEFFICIENTS.map((coeff): Form => {
        const cosine = { coeff, angle };
        return { den, cosine, part: lengthValue(exactLength(0, [cosine])) };
      }),
    ),
  );
  const all = [...FRACTIONS, ...withCosine];
  forms.set(order, all);
  return all;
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
