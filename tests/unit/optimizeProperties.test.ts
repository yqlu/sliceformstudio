import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import type { Design } from '../../src/core/model/design.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import type { Constraint } from '../../src/core/optimize/constraint.ts';
import { constraintValue, DEFAULT_WEIGHTS } from '../../src/core/optimize/evaluate.ts';
import { handlesOf } from '../../src/core/optimize/handles.ts';
import { createObjective } from '../../src/core/optimize/objective.ts';
import { strandStops } from '../../src/core/optimize/trial.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { MOTIF_PARAMETERS } from '../../src/core/pattern/parameters.ts';
import { openCorpus } from '../support/compare.ts';
import {
  allTiles,
  CONSTRAINT_KINDS,
  defOf,
  makeConstraint,
  optimized,
  pickSegment,
  unwrap,
} from '../support/optimize.ts';
import { DESIGNS } from '../support/recordings.ts';

const designs = DESIGNS.map((name) => openCorpus(name).design).filter((design) => {
  const tiles = allTiles(design);
  return (
    tiles.length > 0 &&
    tiles.every(({ def, ownStrands }) => !ownStrands && strandStops(defOf(design, def)).length > 0)
  );
});

const position = fc.tuple(...[0, 1, 2].map(() => fc.double({ min: 0, max: 0.999, noNaN: true })));
/** Two picked segments, what to do with them, and which of the points on offer may move. */
const wish = fc.record({
  kind: fc.constantFrom(...CONSTRAINT_KINDS),
  a: position,
  b: position,
  target: fc.double({ min: 0, max: 90, noNaN: true }),
  offers: fc.array(fc.boolean(), { minLength: 4, maxLength: 4 }),
});

function granted(design: Design, { kind, a, b, target, offers }: Wish): Constraint {
  const segments = [pickSegment(design, a), pickSegment(design, b)] as const;
  const vary = segments
    .flatMap((segment) => unwrap(handlesOf(design, segment)))
    .filter((_, i) => offers[i])
    .map(({ variable }) => variable);
  const value = kind === 'lengthRatio' ? target / 45 : target;
  return { ...makeConstraint(kind, segments, value, vary), weight: DEFAULT_WEIGHTS[kind] };
}
type Wish = typeof wish extends fc.Arbitrary<infer T> ? T : never;

/** Which edges each strand connects and in which order its corners and crossings come. */
const structure = (def: TileDef) =>
  generateStrands(def).map(({ start, end }, i) => {
    const stops = strandStops(def)[i]?.stops.map(({ crossing }) => (crossing ? 'x' : 'o'));
    return `${start.edge} ${end.edge} ${stops?.join('')}`;
  });

test('any run ends, and never makes a design worse or invalid', async () => {
  let improved = 0;
  await fc.assert(
    fc.property(
      fc.constantFrom(...designs),
      fc.array(wish, { minLength: 1, maxLength: 2 }),
      (design, wishes) => {
        const constraints = wishes.map((w) => granted(design, w));
        fc.pre(constraints.every((constraint) => constraintValue(design, constraint).ok));
        fc.pre(constraints.some(({ vary }) => vary.length > 0));
        const result = optimized(design, constraints);

        const score = (d: Design, c: readonly Constraint[]) => {
          const { start, scoreAt } = unwrap(createObjective(d, c));
          return scoreAt(start);
        };
        const [before, after] = [score(design, constraints), score(result.design, result.constraints)];
        if (result.motifs.length === 0) {
          expect(result.constraints).toEqual(constraints);
        } else {
          // Both what the constraints add up to and what the search minimizes.
          expect(after.misfit).toBeLessThan(before.misfit);
          expect(after.total).toBeLessThan(before.total);
          improved += 1;
        }

        const varied = new Set(constraints.flatMap(({ vary }) => vary.map(({ def }) => def)));
        for (const { def: id } of result.motifs) {
          expect(varied).toContain(id);
          const [was, is] = [defOf(design, id), defOf(result.design, id)];
          expect(structure(is).sort()).toEqual(structure(was).sort());
          const { motif } = is;
          if (motif.kind === 'custom') {
            const numbers = motif.templates.flatMap((t) => t.controlPoints.flatMap(({ x, y }) => [x, y]));
            expect(numbers.every(Number.isFinite)).toBe(true);
          } else if ('angle' in motif) {
            const { min, max } = MOTIF_PARAMETERS[motif.kind](shapeEdges(is.shape).length).angle;
            expect(motif.angle).toBeGreaterThanOrEqual(min);
            expect(motif.angle).toBeLessThanOrEqual(max);
          }
        }
      },
    ),
    { numRuns: 50, seed: 1 },
  );
  expect(improved).toBeGreaterThan(15);
});
