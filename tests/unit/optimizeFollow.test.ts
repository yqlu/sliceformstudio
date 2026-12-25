import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex, strandIndex, tileDefId } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import type { CustomTemplate, TileDef } from '../../src/core/model/tile.ts';
import type { Constraint } from '../../src/core/optimize/constraint.ts';
import { followStrands } from '../../src/core/optimize/follow.ts';
import { createObjective, type Objective, REFUSED } from '../../src/core/optimize/objective.ts';
import { strandStops } from '../../src/core/optimize/trial.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { openCorpus } from '../support/compare.ts';
import {
  allTiles,
  defOf,
  LegacyDesign,
  makeConstraint,
  optimized,
  type RecordedRun,
  unwrap,
  valuesOf,
  withOneTile,
} from '../support/optimize.ts';
import { corpusText, DESIGNS, recordedScenario, type XY } from '../support/recordings.ts';

const hankinDefs = DESIGNS.flatMap((name) => {
  const { design } = openCorpus(name);
  return design.palette.flatMap((def) =>
    def.motif.kind === 'hankin' && generateStrands(def).length > 0 ? [{ name, design, def }] : [],
  );
});
const at = (def: TileDef, angle: number): TileDef => {
  if (def.motif.kind !== 'hankin') throw new Error('Expected a Hankin motif');
  return { ...def, motif: { ...def.motif, angle: degrees(angle) } };
};
const sequence = (def: TileDef, strand: number): string =>
  defined(strandStops(def)[strand], 'strand')
    .stops.map(({ crossing }) => (crossing ? 'x' : 'o'))
    .join('');
const edges = (def: TileDef, strand: number): string => {
  const { start, end } = defined(generateStrands(def)[strand], 'strand');
  return `${start.edge}-${end.edge}`;
};
const numbers = (def: TileDef) => [...generateStrands(def).keys()];

/** The score of a run that varies the angle of one definition, and measures another tile if there is one. */
function varyingAngle(design: Design, def: TileDef): Objective['scoreAt'] {
  const drawn = allTiles(design).filter(
    (tile) => !tile.ownStrands && generateStrands(defOf(design, tile.def)).length > 0,
  );
  const tile = defined(drawn.find((other) => other.def !== def.id) ?? drawn[0], 'tile');
  const segment = { strand: { tile: tile.id, strand: strandIndex(0) }, from: 0, to: 1 };
  const vary = [{ kind: 'motifAngle', def: def.id }] as const;
  return unwrap(createObjective(design, [makeConstraint('lengthOf', [segment, segment], 30, vary)])).scoreAt;
}

describe('another Hankin angle', () => {
  test('can put the same strands in another order, and every strand is found again', () => {
    let reordered = 0;
    for (const { name, def } of hankinDefs) {
      for (let angle = 2; angle < 90; angle += 4) {
        const after = at(def, angle);
        const places = followStrands(def, after);
        if (!places) continue;
        expect([...places].sort((a, b) => a - b)).toEqual(numbers(def));
        places.forEach((place, strand) => {
          expect(edges(after, place), `${name} at ${angle}`).toBe(edges(def, strand));
          expect(sequence(after, place), `${name} at ${angle}`).toBe(sequence(def, strand));
        });
        if (places.some((place, strand) => place !== strand)) reordered += 1;
      }
    }
    expect(reordered).toBeGreaterThan(50);
  });

  test("close to 90 degrees doesn't mix up the two strands between the same edges", () => {
    // On a square, the four strands then join opposite edges in pairs.
    const square: TileDef = {
      id: tileDefId('square'),
      shape: { kind: 'regular', sides: 4 },
      motif: { kind: 'hankin', angle: degrees(89.9), offset: 0 },
    };
    expect(numbers(square).map((strand) => edges(square, strand))).toEqual(['1-3', '0-2', '1-3', '0-2']);
    expect(followStrands(square, at(square, 89.99))).toEqual([0, 1, 2, 3]);
    expect(followStrands(at(square, 89.99), at(square, 89.99))).toEqual([0, 1, 2, 3]);
  });

  test('is refused if it leaves the tile without strands', () => {
    let empty = 0;
    for (const { name, design, def } of hankinDefs) {
      const scoreAt = varyingAngle(design, def);
      for (let angle = 2; angle <= 90; angle += 4) {
        if (generateStrands(at(def, angle)).length > 0) continue;
        expect(scoreAt([angle]).total, `${name} at ${angle}`).toBe(REFUSED);
        empty += 1;
      }
    }
    expect(empty).toBeGreaterThan(50);
  });

  test('is refused if a strand connects other edges, even with the same corners and crossings', () => {
    let lookedTheSame = 0;
    for (const { name, design, def } of hankinDefs) {
      const scoreAt = varyingAngle(design, def);
      for (let angle = 2; angle < 90; angle += 4) {
        const after = at(def, angle);
        const all = (what: typeof edges) => numbers(after).map((strand) => what(after, strand));
        const were = (what: typeof edges) => numbers(def).map((strand) => what(def, strand));
        if (all(edges).sort().join() === were(edges).sort().join()) continue;
        expect(scoreAt([angle]).total, `${name} at ${angle}`).toBe(REFUSED);
        if (all(sequence).join() === were(sequence).join()) lookedTheSame += 1;
      }
    }
    expect(lookedTheSame).toBeGreaterThan(50);
  });
});

test('a run measures the picked strands to the end, and says which numbers they have then', () => {
  const { runs } = recordedScenario<{ readonly runs: readonly RecordedRun[] }>('optimize-constraints');
  const run = defined(
    runs.find(({ name }) => name === 'meet at 60 degrees, varying two Hankin angles'),
    'run',
  );
  const legacy = new LegacyDesign(corpusText(run.design));
  const picked = run.constraints.map((constraint) => legacy.constraint(constraint, 'picked'));
  const result = optimized(legacy.design, picked);
  expect(valuesOf(result.design, result.constraints)[0]).toBeLessThan(0.001);

  const strands = (design: Design, constraints: readonly Constraint[]) =>
    constraints.flatMap(({ segments }) =>
      segments.map(({ strand: { tile, strand } }) => {
        const { def } = indexDesign(design).tile(tile);
        return { number: strand, edges: edges(def, strand), corners: sequence(def, strand) };
      }),
    );
  const [before, after] = [strands(legacy.design, picked), strands(result.design, result.constraints)];
  expect(after.map(({ edges, corners }) => ({ edges, corners }))).toEqual(
    before.map(({ edges, corners }) => ({ edges, corners })),
  );
  expect(after.map(({ number }) => number)).not.toEqual(before.map(({ number }) => number));
});

describe('three strands that cross each other', () => {
  // One runs from side to side. The other two go from the bottom to the top and cross near its middle. Moving
  // the corner of the second one along can change which of the others a strand meets first.
  const template = (start: number, end: number, offset: number, corner?: XY): CustomTemplate => ({
    edges: {
      kind: 'manual',
      pairs: [{ start: edgeIndex(start, 4), end: edgeIndex(end, 4), flipped: false }],
    },
    startOffset: offset,
    endOffset: offset,
    symmetry: 'none',
    controlPoints: corner ? [{ x: corner[0], y: corner[1] }] : [],
  });
  const withCorner = (corner: XY): TileDef => ({
    id: tileDefId('square'),
    shape: { kind: 'regular', sides: 4 },
    motif: {
      kind: 'custom',
      templates: [template(1, 3, 0), template(0, 2, 0.3, corner), template(0, 2, -0.3)],
    },
  });
  const crossedByThird = (def: TileDef) => generateStrands(def)[2]?.crossings.map(({ other }) => other);
  const before = withCorner([-0.4, 0.1]);

  test('are not followed to a motif where they cross in another order', () => {
    const [near, far] = [withCorner([-0.3, 0.1]), withCorner([0.3, 0.1])];
    expect([before, near, far].map((def) => sequence(def, 2))).toEqual(['oxxo', 'oxxo', 'oxxo']);
    expect([before, near, far].map(crossedByThird)).toEqual([
      [0, 1],
      [0, 1],
      [1, 0],
    ]);
    expect(followStrands(before, near)).toEqual([0, 1, 2]);
    expect(followStrands(before, far)).toBeNull();
  });

  test('are followed while all three cross within a pixel, in whichever order', () => {
    // On a line through the middle of the square, where the other two cross, and a little to either side of it.
    const [left, right] = [withCorner([0.115, 0.2]), withCorner([0.125, 0.2])];
    expect(crossedByThird(left)).not.toEqual(crossedByThird(right));
    for (const strand of [0, 1, 2]) {
      const { stops } = defined(strandStops(left)[strand], 'strand');
      const crossing = defined(
        stops.find((stop) => stop.crossing),
        'crossing',
      );
      expect([...crossing.others].sort()).toEqual([0, 1, 2].filter((other) => other !== strand));
    }
    expect(followStrands(left, right)).toEqual([0, 1, 2]);
  });

  test('still cross in the same order after a run, so a segment ends at the strand it was picked at', () => {
    const { design, tile } = withOneTile(before);
    const segment = { strand: { tile, strand: strandIndex(2) }, from: 0, to: 1 };
    const vary = [{ kind: 'controlPoint', def: before.id, template: 1, point: 0 }] as const;
    // From its start to the first strand it crosses, which is the one that can't move.
    const constraint = makeConstraint('lengthOf', [segment, segment], 20, vary);
    const { motifs, design: after } = optimized(design, [constraint]);
    expect(crossedByThird(defOf(after, before.id))).toEqual([0, 1]);
    expect(motifs).toEqual([]);
  });
});
