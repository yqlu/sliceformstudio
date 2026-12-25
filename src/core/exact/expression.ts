import { err, ok, type Result } from '../brand.ts';
import {
  add,
  asAngle,
  type ExactNumber,
  fraction,
  isZero,
  multiply,
  negate,
  reciprocal,
  squareRoot,
  twiceCosine,
} from './number.ts';
import { piFraction } from './ring.ts';

interface Value {
  readonly value: number;
  /** null for numbers that can't be written with fractions and cosines, such as sqrt(phi), and for unwieldy ones. */
  readonly exact: ExactNumber | null;
}

/** A number as someone typed it: 1.62, 360/7, phi or 2*cos(36). */
export interface TypedNumber extends Value {
  /** Its first character in the text, and the one after its last. */
  readonly from: number;
  readonly to: number;
}

export type ExpressionMistake =
  /** This can't be here. At the end of the text, something is missing. */
  | 'unexpected'
  | 'unknownName'
  | 'divisionByZero'
  /** The square root of a negative number. */
  | 'noRoot'
  | 'tooLarge'
  /** Too many brackets or signs inside each other. */
  | 'tooDeep';

export interface ExpressionError {
  readonly kind: ExpressionMistake;
  /** The character where the mistake is, from 0. */
  readonly at: number;
}

type Parsed<T> = Result<T, ExpressionError>;

/**
 * Numbers and + - * / with the usual order, brackets, phi, sqrt, and cos, sin and tan in degrees. Also as people write or
 * paste them: φ, √2, 2√2, 2phi, 3 × 4, 90°.
 */
export const parseNumber = (text: string): Parsed<TypedNumber> => new Parser(text).number();

/** Such numbers with commas between them. Square brackets around them and a comma after the last one change nothing. */
export const parseList = (text: string): Parsed<readonly TypedNumber[]> => new Parser(text).list();

/** Keeps the functions below from running out of stack. */
const MAX_DEPTH = 100;

class Parser {
  readonly #text: string;
  #at = 0;
  /** After the last thing that was read. Spaces may follow. */
  #end = 0;
  #depth = 0;

  constructor(text: string) {
    this.#text = text;
  }

  number(): Parsed<TypedNumber> {
    const number = this.#entry();
    return number.ok ? this.#nothingAfter(number.value) : number;
  }

  list(): Parsed<readonly TypedNumber[]> {
    const isOpen = this.#take(/\[/y) !== null;
    const isAtEnd = () => (isOpen ? this.#take(/\]/y) !== null : this.#skipSpaces() === this.#text.length);
    const numbers: TypedNumber[] = [];
    while (!isAtEnd()) {
      const number = this.#entry();
      if (!number.ok) return number;
      numbers.push(number.value);
      if (this.#take(/,/y)) continue;
      if (isAtEnd()) break;
      return this.#mistake('unexpected');
    }
    return this.#nothingAfter(numbers);
  }

  #nothingAfter<T>(value: T): Parsed<T> {
    this.#skipSpaces();
    return this.#at < this.#text.length ? this.#mistake('unexpected') : ok(value);
  }

  #entry(): Parsed<TypedNumber> {
    const from = this.#skipSpaces();
    const sum = this.#sum();
    return sum.ok ? ok({ ...sum.value, from, to: this.#end }) : sum;
  }

  #sum(): Parsed<Value> {
    const from = this.#skipSpaces();
    let total = this.#product();
    while (total.ok) {
      const sign = this.#take(/[+\-−–]/y);
      if (!sign) break;
      const next = this.#product();
      if (!next.ok) return next;
      total = this.#checked(plus(total.value, sign === '+' ? next.value : minus(next.value)), from);
    }
    return total;
  }

  #product(): Parsed<Value> {
    const from = this.#skipSpaces();
    let total = this.#factor();
    let isDivided = false;
    while (total.ok) {
      // 2phi and 2√2 are products too. But 1/2phi could mean two things, and in 1 phi a comma may be missing.
      const isDirect: boolean = !isDivided && /[\p{L}√(]/u.test(this.#text.charAt(this.#end));
      const sign: string | null = isDirect ? '*' : this.#take(/[*×·⋅/÷]/y);
      if (!sign) break;
      const divides = sign === '/' || sign === '÷';
      isDivided ||= divides;
      const at = this.#skipSpaces();
      const next = this.#factor();
      if (!next.ok) return next;
      if (divides && next.value.value === 0) return this.#mistake('divisionByZero', at);
      total = this.#checked((divides ? over : times)(total.value, next.value), from);
    }
    return total;
  }

  #factor(): Parsed<Value> {
    if (this.#depth === MAX_DEPTH) return this.#mistake('tooDeep');
    this.#depth++;
    const result = this.#signedFactor();
    this.#depth--;
    return result;
  }

  #signedFactor(): Parsed<Value> {
    const at = this.#skipSpaces();
    if (this.#take(/[-−–]/y)) {
      const next = this.#factor();
      return next.ok ? ok(minus(next.value)) : next;
    }
    const digits = this.#take(/(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/iy);
    if (digits) {
      // Angles are in degrees anyway. The second one is on Spanish and Italian keyboards.
      this.#take(/[°º]/y);
      return this.#checked(decimal(digits), at);
    }
    const name = this.#take(/√|\p{L}+/uy)?.toLowerCase();
    if (name === undefined) return this.#inBrackets();
    if (PHI_NAMES.has(name)) return ok(PHI);
    const compute = FUNCTIONS.get(name === '√' ? 'sqrt' : name);
    if (!compute) return this.#mistake('unknownName', at);
    const inside = name === '√' ? this.#factor() : this.#inBrackets();
    if (!inside.ok) return inside;
    const result = compute(inside.value);
    return result.ok ? this.#checked(result.value, at) : this.#mistake(result.error, at);
  }

  #inBrackets(): Parsed<Value> {
    if (!this.#take(/\(/y)) return this.#mistake('unexpected');
    const sum = this.#sum();
    return sum.ok && !this.#take(/\)/y) ? this.#mistake('unexpected') : sum;
  }

  #checked(value: Value, at: number): Parsed<Value> {
    return Number.isFinite(value.value) ? ok(value) : this.#mistake('tooLarge', at);
  }

  #mistake(kind: ExpressionMistake, at = this.#skipSpaces()): Parsed<never> {
    return err({ kind, at });
  }

  #skipSpaces(): number {
    while (/\s/.test(this.#text.charAt(this.#at))) this.#at++;
    return this.#at;
  }

  /** What comes next, if it looks like this. The pattern has to be sticky. */
  #take(pattern: RegExp): string | null {
    pattern.lastIndex = this.#skipSpaces();
    const found = pattern.exec(this.#text)?.[0];
    if (found === undefined) return null;
    this.#at += found.length;
    this.#end = this.#at;
    return found;
  }
}

/** The rounded value of a difference can be a little off 0. */
const number = (value: number, exact: ExactNumber | null): Value => ({
  value: exact && isZero(exact) ? 0 : value,
  exact,
});

/** Far more than any length needs. Adding up thousands of fractions would take seconds without a limit. */
const MAX_DENOMINATOR = 10n ** 100n;

function both(
  a: Value,
  b: Value,
  compute: (a: ExactNumber, b: ExactNumber) => ExactNumber | null,
): ExactNumber | null {
  const exact = a.exact && b.exact && compute(a.exact, b.exact);
  return exact && exact.denominator <= MAX_DENOMINATOR ? exact : null;
}

const plus = (a: Value, b: Value): Value => number(a.value + b.value, both(a, b, add));
const minus = (a: Value): Value => number(-a.value, a.exact && negate(a.exact));
const times = (a: Value, b: Value): Value => number(a.value * b.value, both(a, b, multiply));
const over = (a: Value, b: Value): Value =>
  number(
    a.value / b.value,
    both(a, b, (x, y) => {
      const inverse = reciprocal(y);
      return inverse && multiply(x, inverse);
    }),
  );

const whole = (n: number): Value => number(n, fraction(BigInt(n), 1n));

/** In lower case. Fonts and keyboards differ in which of the two Greek ones they have. */
const PHI_NAMES: ReadonlySet<string> = new Set(['phi', 'φ', 'ϕ']);
const PHI: Value = { value: 2 * Math.cos(Math.PI / 5), exact: twiceCosine(piFraction(1, 5)) };

/** More decimals than this are only a number close to 0. */
const MAX_DECIMALS = 1000;

/** The fraction that a decimal number stands for: 1.62 is 162/100. */
function decimal(text: string): Value {
  const [, before = '', after = '', exponent = '0'] = /^(\d*)\.?(\d*)(?:e(.+))?$/i.exec(text) ?? [];
  const zeros = Number(exponent) - after.length;
  const digits = BigInt(before + after);
  const value = Number(text);
  if (Math.abs(zeros) > MAX_DECIMALS) return { value, exact: null };
  const power = 10n ** BigInt(Math.abs(zeros));
  return { value, exact: zeros < 0 ? fraction(digits, power) : fraction(digits * power, 1n) };
}

type Compute = (x: Value) => Result<Value, ExpressionMistake>;

function cosine({ value, exact }: Value): Value {
  const angle = exact && asAngle(exact);
  const twice = angle && twiceCosine(angle);
  return number(Math.cos((value * Math.PI) / 180), twice && multiply(twice, fraction(1n, 2n)));
}
const sine = (x: Value): Value => cosine(plus(whole(90), minus(x)));

const FUNCTIONS: ReadonlyMap<string, Compute> = new Map<string, Compute>([
  ['cos', (x) => ok(cosine(x))],
  ['sin', (x) => ok(sine(x))],
  ['tan', (x) => (cosine(x).value === 0 ? err('divisionByZero') : ok(over(sine(x), cosine(x))))],
  [
    'sqrt',
    (x) => (x.value < 0 ? err('noRoot') : ok(number(Math.sqrt(x.value), x.exact && squareRoot(x.exact)))),
  ],
]);
