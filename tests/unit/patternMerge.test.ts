import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { mergeNearParallel } from '../../src/core/pattern/merge.ts';
import { openCorpus } from '../support/compare.ts';
import { type EditorStep, expectStrands, importMotif } from '../support/pattern.ts';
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
  test.each(drawn)('$about', ({ slfm, steps, before, after }) => {
    const motif = defined(steps.at(-1)?.palette?.motif, 'motif');
    const def = importMotif(slfm, 0, motif);
    const strands = generateStrands(def);
    expectStrands(strands, before, 4, 'before');
    expectStrands(mergeNearParallel(strands, def.shape), after, 4, 'after');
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
