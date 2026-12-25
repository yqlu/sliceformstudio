import { gcd } from './integers.ts';
import { type ExactLength, type PiFraction, piFraction } from './ring.ts';

// How to type exact numbers, for parseNumber to read.

/** In degrees: 360/7, 67.5 or 90. */
export function angleText({ num, den }: PiFraction): string {
  const { num: degrees, den: parts } = piFraction(180 * num, den);
  // Halves, quarters and eighths are easier to read as decimals.
  return 8 % parts === 0 ? String(degrees / parts) : `${degrees}/${parts}`;
}

/** So many times a number that has a name, or one divided by it. */
interface Term {
  readonly factor: number;
  readonly name: string;
  readonly inverse?: boolean;
}

/** Lengths with more than four decimals are never exact. */
const FOUR_DECIMALS = 10_000;

/** In edge units: phi, 1.62, 1 + sqrt(2) or 2*cos(360/7). */
export function lengthText(length: ExactLength): string {
  const { integer, cosines, denominator } = length;
  const all: readonly Term[] = isRootOf5(length)
    ? [{ factor: -integer, name: 'sqrt(5)' }]
    : [{ factor: integer, name: '' }, ...cosines.map(cosineTerm)];
  const terms = all.filter(({ factor }) => factor !== 0);
  const divisor = gcd(denominator, ...terms.map(({ factor }) => factor));
  const inOrder = terms
    .map((term) => ({ ...term, factor: term.factor / divisor }))
    // A list that begins with a minus is harder to read.
    .sort((a, b) => Number(a.factor < 0) - Number(b.factor < 0));
  const sum = inOrder.reduce((text, term) => {
    const size = termText({ ...term, factor: Math.abs(term.factor) });
    if (text === '') return term.factor < 0 ? `-${size}` : size;
    return `${text} ${term.factor < 0 ? '-' : '+'} ${size}`;
  }, '');
  const parts = denominator / divisor;
  if (parts === 1) return sum || '0';
  const [first, ...others] = inOrder;
  // Someone typed this as a decimal.
  if (cosines.length === 0 && FOUR_DECIMALS % parts === 0) return String(integer / denominator);
  if (others.length > 0) return `(${sum})/${parts}`;
  return first?.inverse ? `${first.factor}/(${parts}*${first.name})` : `${sum}/${parts}`;
}

/** 2φ - 1 is √5. */
const isRootOf5 = ({ integer, cosines }: ExactLength): boolean =>
  cosines.length === 1 &&
  cosines.every(({ coeff, angle }) => angle.den === 5 && angle.num === 1 && coeff === -2 * integer);

function cosineTerm({ coeff, angle }: ExactLength['cosines'][number]): Term {
  switch (`${angle.num}/${angle.den}`) {
    case '1/4':
      return { factor: coeff, name: 'sqrt(2)' };
    case '1/5':
      return { factor: coeff, name: 'phi' };
    case '1/6':
      return { factor: coeff, name: 'sqrt(3)' };
    case '2/5':
      return { factor: coeff, name: 'phi', inverse: true };
    default:
      return { factor: 2 * coeff, name: `cos(${angleText(angle)})` };
  }
}

function termText({ factor, name, inverse = false }: Term): string {
  if (name === '') return String(factor);
  if (inverse) return `${factor}/${name}`;
  return factor === 1 ? name : `${factor}*${name}`;
}
