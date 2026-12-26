// This is the search of the legacy app, step for step. The tests "asks for the same values as the legacy one" and "tries the
// same motifs as the legacy one" compare it with recordings, to check the port. A better search would make them fail without
// being wrong. What has to hold for any search is that every recorded run ends at least as well as it did then.

import { defined } from '../brand.ts';

/**
 * A search that has no function of its own. It yields each place where it wants to know the value and is
 * resumed with that value, so the caller decides when to go on, what to report and whether to stop.
 */
export type Search<Place, Found> = Generator<Place, Found, number>;

export type Vector = readonly number[];
export type Interval = readonly [from: number, to: number];

const GROWTH = 1.618;
const GOLDEN = 0.618;

/**
 * bracket gives up this far out, for functions that level off. A drawing is never this big, and well before
 * the end of the number range two neighbouring numbers are further apart than the precision, so the golden
 * section would never finish.
 */
const FAR_AWAY = 1e6;
/** powell gives up after this many rounds. The longest recorded search takes 11. */
const MAX_ROUNDS = 100;

/**
 * Walks downhill from `start` in growing steps until the value rises again. null when it never does.
 *
 * When neither neighbour is lower, the interval comes back reversed. goldenSection then returns its middle,
 * which is `start`, without asking for a value.
 */
export function* bracket(start: number, step: number): Search<number, Interval | null> {
  let behind = start;
  let ahead: number;
  if ((yield start + step) < (yield start)) ahead = start + step;
  else if ((yield start - step) < (yield start)) ahead = start - step;
  else return [start + step, start - step];

  let first = behind;
  while (!((yield ahead) > (yield behind))) {
    if (Math.abs(ahead) > FAR_AWAY) return null;
    [first, behind, ahead] = [behind, ahead, ahead + GROWTH * (ahead - behind)];
  }
  return ahead > first ? [first, ahead] : [ahead, first];
}

/** Narrows the interval around a minimum until it is shorter than `precision`, and returns its middle. */
export function* goldenSection([from, to]: Interval, precision: number): Search<number, number> {
  let left = from + (1 - GOLDEN) * (to - from);
  let right = from + GOLDEN * (to - from);
  while (to - from >= precision) {
    if ((yield right) < (yield left)) {
      from = left;
      left = right;
      right = from + GOLDEN * (to - from);
    } else {
      to = right;
      right = left;
      left = from + (1 - GOLDEN) * (to - from);
    }
  }
  return (from + to) / 2;
}

/**
 * Powell's method: minimizes along one direction after another, and keeps replacing the oldest direction
 * with the overall movement of the last round. Needs no gradient.
 */
export function* powell(start: Vector, precision: number): Search<Vector, Vector> {
  let directions: Vector[] = start.map((_, i) => start.map((_, j) => (i === j ? 1 : 0)));
  let from = start;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let to = from;
    for (const direction of directions) to = yield* searchAlong(to, direction, precision / 10);
    const movement = minus(to, from);
    if (length(movement) < precision) return to;

    const further = yield* searchAlong(to, movement, precision / 10);
    const valueFurther = yield further;
    const gain = valueFurther - (further.every((x, i) => x === to[i]) ? valueFurther : yield to);
    // Written so that NaN stops the search.
    if (!(Math.abs(gain) >= precision)) return further;
    directions = [...directions.slice(1), movement];
    from = further;
  }
  return from;
}

function* searchAlong(origin: Vector, direction: Vector, precision: number): Search<Vector, Vector> {
  const size = length(direction);
  const at = (distance: number) =>
    origin.map((x, i) => x + (defined(direction[i], 'direction') / size) * distance);
  const line = remembering(minimizeFromZero(precision));
  let step = line.next();
  while (!step.done) step = line.next(yield at(step.value));
  return at(step.value);
}

function* minimizeFromZero(precision: number): Search<number, number> {
  const interval = yield* bracket(0, precision);
  return interval ? yield* goldenSection(interval, precision) : 0;
}

/** How many of the latest values a line search remembers. bracket and goldenSection ask for most of them twice. */
const MEMORY = 20;

/** Only passes on questions whose answer isn't among the most recently used ones. */
function* remembering<Found>(search: Search<number, Found>): Search<number, Found> {
  const recent = new Map<number, number>();
  let step = search.next();
  while (!step.done) {
    const place = step.value;
    const value = recent.get(place) ?? (yield place);
    recent.delete(place);
    recent.set(place, value);
    if (recent.size > MEMORY) recent.delete(defined(recent.keys().next().value, 'oldest place'));
    step = search.next(value);
  }
  return step.value;
}

const minus = (a: Vector, b: Vector): Vector => a.map((x, i) => x - defined(b[i], 'coordinate'));
const length = (a: Vector): number => Math.sqrt(a.reduce((sum, x) => sum + x * x, 0));
