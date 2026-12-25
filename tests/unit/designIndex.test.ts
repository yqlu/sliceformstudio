import { expect, test } from 'vitest';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { openCorpus } from '../support/compare.ts';

test('an index is built once, and forgotten after many other designs have been looked at', () => {
  const { design } = openCorpus('starter/hexagons');
  const lookAtOthers = (count: number) => {
    for (let i = 0; i < count; i++) indexDesign({ ...design });
  };
  const index = indexDesign(design);
  expect(index.design).toBe(design);
  for (let i = 0; i < 10; i++) {
    lookAtOthers(3);
    expect(indexDesign(design)).toBe(index);
  }
  // Undo steps would fill the memory if all of them kept theirs.
  lookAtOthers(20);
  expect(indexDesign(design)).not.toBe(index);
});
