import { describe, expect, test } from 'vitest';
import {
  bracket,
  goldenSection,
  type Interval,
  powell,
  type Search,
  type Vector,
} from '../../src/core/optimize/search.ts';
import { expectNear, expectSame } from '../support/compare.ts';
import { recordedScenario } from '../support/recordings.ts';

interface RecordedSearch {
  readonly oneVariable: readonly {
    readonly name: string;
    readonly runs: readonly {
      readonly bracket: {
        readonly start: number;
        readonly eps: number;
        readonly interval: Interval | string;
        readonly evaluations: number;
        /** The first 60. */
        readonly visited: readonly number[];
      };
      readonly goldsec?: {
        readonly result: number;
        readonly evaluations: number;
        readonly distinct: number;
      };
    }[];
  }[];
  readonly powell: readonly {
    readonly name: string;
    readonly start: Vector;
    readonly eps: number;
    readonly result: Vector;
    readonly value: number;
    readonly evaluations: number;
    readonly lastVisited: Vector;
    /** The first 80. */
    readonly visited: readonly Vector[];
  }[];
}
const { search } = recordedScenario<{ readonly search: RecordedSearch }>('optimize-probes');

// The recorder ran the legacy search on these. Their names are in the recording, the formulas next to them.
const ONE_VARIABLE: Readonly<Record<string, (x: number) => number>> = {
  parabola: (x) => (x - 3) ** 2,
  'absolute value': (x) => Math.abs(x + 2),
  'two valleys': (x) => x ** 4 - 3 * x ** 2 + x,
  'flat bottom': (x) => Math.max(0, x ** 2 - 1),
  wall: (x) => (x > 0.5 ? 1e10 : Math.abs(x - 1)),
  'levels off': (x) => Math.exp(-x),
};
const MANY_VARIABLES: Readonly<Record<string, (at: Vector) => number>> = {
  'shifted bowl': ([x = 0, y = 0]) => (x - 1) ** 2 + (y + 2) ** 2,
  'tilted bowl': ([x = 0, y = 0]) => x ** 2 + x * y + y ** 2 - 3 * x,
  Rosenbrock: ([x = 0, y = 0]) => (1 - x) ** 2 + 100 * (y - x ** 2) ** 2,
  'creased, three variables': ([x = 0, y = 0, z = 0]) => Math.abs(x - 1) + 2 * Math.abs(y - x) + (z + y) ** 2,
  'already at the minimum': ([x = 0, y = 0]) => x * x + y * y,
};

function run<Place, Found>(steps: Search<Place, Found>, f: (place: Place) => number) {
  const visited: Place[] = [];
  let step = steps.next();
  while (!step.done) {
    visited.push(step.value);
    step = steps.next(f(step.value));
  }
  return { found: step.value, visited };
}

/** Recordings have 12 significant digits. */
const expectClose = (actual: number, wanted: number, where: string) =>
  expectNear(actual, wanted, 1e-10 * Math.max(1, Math.abs(wanted)), where);
const expectVector = (actual: Vector, wanted: Vector, where: string) => {
  expectSame(actual.length, wanted.length, `${where} size`);
  wanted.forEach((x, i) => {
    expectClose(actual[i] ?? Number.NaN, x, `${where} ${i}`);
  });
};

describe('the search asks for the same values as the legacy one', () => {
  test.each(search.oneVariable)('along a line: $name', ({ name, runs }) => {
    const f = ONE_VARIABLE[name];
    if (!f) throw new Error(`No formula for ${name}`);
    for (const { bracket: recorded, goldsec } of runs) {
      const { start, eps, interval } = recorded;
      if (typeof interval === 'string') continue; // it never returned
      const { found, visited } = run(bracket(start, eps), f);
      const where = `${name} from ${start}`;
      expectSame(visited.length, recorded.evaluations, `${where} evaluations`);
      expectVector(visited.slice(0, 60), recorded.visited, `${where} visited`);
      expectVector(found ?? [], interval, `${where} interval`);

      const narrowed = run(goldenSection(found ?? [0, 0], eps), f);
      expectClose(narrowed.found, goldsec?.result ?? Number.NaN, `${where} result`);
      expectSame(narrowed.visited.length, goldsec?.evaluations, `${where} evaluations of goldsec`);
      expectSame(new Set(narrowed.visited).size, goldsec?.distinct, `${where} distinct places`);
    }
  });

  test.each(search.powell)('in all directions: $name', (recorded) => {
    const f = MANY_VARIABLES[recorded.name];
    if (!f) throw new Error(`No formula for ${recorded.name}`);
    const { found, visited } = run(powell(recorded.start, recorded.eps), f);
    expect(visited.length).toBe(recorded.evaluations);
    recorded.visited.forEach((place, i) => {
      expectVector(visited[i] ?? [], place, `place ${i}`);
    });
    expectVector(visited.at(-1) ?? [], recorded.lastVisited, 'last place');
    expectVector(found, recorded.result, 'result');
    expectClose(f(found), recorded.value, 'value');
  });
});

describe('where the legacy search never returns', () => {
  const levelsOff = search.oneVariable.find(({ name }) => name === 'levels off')?.runs[0]?.bracket;
  const f = (x: number) => Math.exp(-x);

  test('bracket gives up on a function that levels off, after the same places', () => {
    expect(levelsOff?.interval).toBe('Error: stopped after 10000 evaluations');
    const { found, visited } = run(bracket(0, 0.001), f);
    expect(found).toBeNull();
    expectVector(visited.slice(0, 60), levelsOff?.visited ?? [], 'visited');
  });

  test('bracket gives up on a minimum that is farther away than any drawing is large', () => {
    // Neighbouring numbers are further apart there than the precision, so the golden section would never end.
    expect(run(bracket(0, 0.001), (x) => Math.abs(x - 1e13)).found).toBeNull();
    expect(run(bracket(0, 0.001), (x) => Math.abs(x + 1e5)).found).not.toBeNull();
  });

  test('powell then stays where it is along that direction', () => {
    const { found } = run(powell([0, 5], 0.001), ([x = 0, y = 0]) => f(x) + (y - 3) ** 2);
    expect(found[0]).toBe(0);
    expect(found[1]).toBeCloseTo(3, 3);
  });
});

test('the search gives up on a minimum that keeps moving away', () => {
  let tried = 0;
  const search = powell([0, 0], 0.001);
  let step = search.next();
  while (!step.done && tried < 100_000) {
    tried += 1;
    const minimum = 1 + Math.floor(tried / 20);
    const [x = 0, y = 0] = step.value;
    step = search.next((x - minimum) ** 2 + (y - minimum) ** 2);
  }
  expect(step.done).toBe(true);
  expect(tried).toBeGreaterThan(1000);
});

test('a value that is not a number ends the search', () => {
  const { found, visited } = run(powell([1, 2], 0.001), () => Number.NaN);
  expect(found).toEqual([1, 2]);
  // Once on either side in both directions, and the start itself each time.
  expect(visited.length).toBeLessThanOrEqual(8);
});
