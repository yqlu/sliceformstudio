/** Of numbers that aren't all 0. */
export const gcd = (...numbers: readonly number[]): number =>
  numbers.reduce((a, b) => {
    let [rest, divisor] = [Math.abs(a), Math.abs(b)];
    while (divisor > 0) [rest, divisor] = [divisor, rest % divisor];
    return rest;
  }, 0);

/** Of positive numbers. */
export const lcm = (...numbers: readonly number[]): number =>
  numbers.reduce((a, b) => (a / gcd(a, b)) * b, 1);

/** The remainder that lies between 0 and `modulus`, also for negative numbers. */
export const wrap = (x: number, modulus: number): number => ((x % modulus) + modulus) % modulus;
