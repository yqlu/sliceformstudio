import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex } from '../../src/core/brand.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { TileShape } from '../../src/core/model/tile.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { mergeNearParallel } from '../../src/core/pattern/merge.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { expectPoint, openCorpus } from '../support/compare.ts';
import { cornersNowKept, type EditorStep, expectStrands, importMotif } from '../support/pattern.ts';
import { type RecordedStrand, recordedDesign, recordedScenario } from '../support/recordings.ts';

interface Merged {
  readonly about: string;
  readonly steps: readonly EditorStep[];
  readonly before: readonly RecordedStrand[];
  readonly after: readonly RecordedStrand[];
}
const { drawn, reordered } = recordedScenario<{
  readonly drawn: readonly (Merged & { readonly slfm: string })[];
  readonly reordered: readonly (Merged & { readonly design: string; readonly polygonID: number })[];
}>('motifs-merge');

describe('strands on a square', () => {
  test.each(drawn)('$about', ({ about, slfm, steps, before, after }) => {
    const motif = defined(steps.at(-1)?.palette?.motif, 'motif');
    const def = importMotif(slfm, 0, motif);
    const strands = generateStrands(def);
    expectStrands(strands, before, 4, 'before');
    const merged = mergeNearParallel(strands, def.shape);
    const line = cornersNowKept(about, before, after);
    if (!line) return expectStrands(merged, after, 4, 'after');
    expect(merged).toHaveLength(1);
    expect(merged[0]?.vertices).toHaveLength(line.length);
    line.forEach((point, i) => {
      expectPoint(defined(merged[0]?.vertices[i], 'vertex'), point, 1e-4, `vertex ${i}`);
    });
  });
});

/** A line through the origin that starts at `heading` and then turns, in degrees, after every 20 px. */
function lineWith(turns: readonly number[], heading = 0): readonly Point<'tile'>[] {
  let at: Point<'tile'> = { x: 0, y: 0 };
  let direction = heading;
  const points = [at];
  for (const turn of [0, ...turns]) {
    direction += turn;
    const radians = (direction * Math.PI) / 180;
    at = { x: at.x + 20 * Math.cos(radians), y: at.y + 20 * Math.sin(radians) };
    points.push(at);
  }
  return points;
}

/** Merges a line as a strand on a tile that is only there to have an edge at each of its ends. */
function mergeLine(line: readonly Point<'tile'>[]): readonly Point<'tile'>[] {
  const [start, end] = [defined(line[0], 'start'), defined(line.at(-1), 'end')];
  const shape: TileShape = {
    kind: 'measured',
    vertices: [start, end].flatMap(({ x, y }) => [
      { x, y: y - 10 },
      { x, y: y + 10 },
    ]),
  };
  const strands = placeStrands(shape, [
    {
      start: { edge: edgeIndex(0, 4), proportion: 0.5 },
      end: { edge: edgeIndex(2, 4), proportion: 0.5 },
      path: { kind: 'absolute', points: line.slice(1, -1) },
    },
  ]);
  return defined(mergeNearParallel(strands, shape)[0], 'strand').vertices;
}

/** Which corners of a line stay, counted from 1. */
function keptCorners(line: readonly Point<'tile'>[]): readonly number[] {
  return mergeLine(line)
    .slice(1, -1)
    .map((corner) => line.findIndex(({ x, y }) => Math.hypot(corner.x - x, corner.y - y) < 1e-3));
}

describe('which corners stay', () => {
  test.each<{ about: string; turns: readonly number[]; stay: readonly number[] }>([
    { about: 'one of less than 4 degrees goes', turns: [3.9], stay: [] },
    { about: 'one of more than 4 degrees stays', turns: [4.1], stay: [1] },
    { about: 'one of exactly 4 degrees goes, as in starter/18filler', turns: [4], stay: [] },
    { about: 'slight ones go if they add up to less than 4 degrees', turns: [1, 1, 1], stay: [] },
    { about: 'or if they undo each other', turns: [3, -3, 3, -3], stay: [] },
    { about: 'an arc of 9 degrees keeps its middle', turns: [3, 3, 3], stay: [2] },
    { about: 'a long arc keeps corners at even distances', turns: Array(9).fill(1.5), stay: [3, 5, 7] },
    { about: 'a slight one next to a sharp one goes', turns: [0.5, 30, 0.5], stay: [2] },
    { about: 'a sharp turn back between two slight ones stays', turns: [3, -6, 3], stay: [2] },
    { about: 'if either of two would do, the sharper one stays', turns: [3.9, 0.2], stay: [1] },
    { about: 'if they are equal, both stay and the strand stays symmetric', turns: [3, 3], stay: [1, 2] },
  ])('$about', ({ turns, stay }) => {
    expect(keptCorners(lineWith(turns))).toEqual(stay);
    // Towards -x, where headings jump from 180 to -180 degrees.
    expect(keptCorners(lineWith(turns, 179))).toEqual(stay);
  });

  const turns = fc.array(
    fc.oneof(
      { weight: 3, arbitrary: fc.integer({ min: -45, max: 45 }).map((n) => n / 10) },
      { weight: 1, arbitrary: fc.integer({ min: -170, max: 170 }) },
    ),
    { minLength: 1, maxLength: 12 },
  );
  const heading = fc.integer({ min: -180, max: 180 });

  test('it does not matter from which end the strand is read', async () => {
    await fc.assert(
      fc.property(turns, heading, (turns, heading) => {
        const line = lineWith(turns, heading);
        expect(mergeLine(line.toReversed())).toEqual(mergeLine(line).toReversed());
      }),
      { numRuns: 1000, seed: 1 },
    );
  });

  test('segments that become one are all within 4 degrees of each other', async () => {
    await fc.assert(
      fc.property(turns, heading, (turns, heading) => {
        const ends = [0, ...keptCorners(lineWith(turns, heading)), turns.length + 1];
        const headings = [0, ...turns].map((_, i) => turns.slice(0, i).reduce((sum, turn) => sum + turn, 0));
        ends.slice(1).forEach((end, i) => {
          const merged = headings.slice(ends[i], end);
          expect(Math.max(...merged) - Math.min(...merged)).toBeLessThan(4.001);
        });
      }),
      { numRuns: 1000, seed: 2 },
    );
  });
});

test('merging does not depend on the order of the strands', () => {
  // After Confirm, the legacy app looks for corners in the palette's old order and removes them from copies in
  // the new order. So it misses them all, and strips keep creases that they lose when the file is reopened.
  // Here the strands that lose a corner are the ones that have it.
  const [loaded, confirmed] = [defined(reordered[0], 'as loaded'), defined(reordered[1], 'after Confirm')];
  const t = recordedDesign(loaded.design).palette.findIndex((tile) => tile.polygonID === loaded.polygonID);
  const { design, storedStrands } = openCorpus(loaded.design);
  const def = defined(design.palette[t], 'definition');
  const sides = shapeEdges(def.shape).length;

  const stored = defined(storedStrands.get(def.id), 'stored strands');
  expectStrands(stored, loaded.before, sides, 'as loaded, before');
  expectStrands(mergeNearParallel(stored, def.shape), loaded.after, sides, 'as loaded, after');

  const generated = generateStrands(def);
  expectStrands(generated, confirmed.before, sides, 'after Confirm, before');
  expect(confirmed.after).toEqual(confirmed.before);
  const corners = (strands: readonly { readonly vertices: readonly unknown[] }[]) =>
    strands.map(({ vertices }) => vertices.length - 2).sort();
  expect(corners(mergeNearParallel(generated, def.shape))).toEqual(
    corners(mergeNearParallel(stored, def.shape)),
  );
});

test('gives back the same list when there is nothing to merge', () => {
  const { design } = openCorpus('starter/squares');
  const def = defined(design.palette[0], 'definition');
  const strands = generateStrands(def);
  expect(mergeNearParallel(strands, def.shape)).toBe(strands);
});
