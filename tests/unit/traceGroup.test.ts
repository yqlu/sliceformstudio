import { expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { corpusText } from '../support/recordings.ts';
import { openStored, specsFrom, traceAll } from '../support/trace.ts';
import { drawDesign } from '../support/traceDrawing.ts';

test('edges that touch are not a jump, even if they are linked', () => {
  const { design, storedStrands } = openStored(corpusText('gallery/azura'));
  const linked: Design = {
    ...design,
    groups: design.groups.map((group) => (group.kind === 'measured' ? { ...group, joins: [] } : group)),
    links: design.groups.flatMap((group) => (group.kind === 'measured' ? group.joins : [])),
  };
  const [expected] = traceAll(design, storedStrands);
  const [actual] = traceAll(linked, storedStrands);
  expect(actual).toEqual(expected);
  expect(outlineStrips(linked, defined(actual, 'group'))).toEqual(
    outlineStrips(design, defined(expected, 'group')),
  );
});

test('slight creases are removed, but not from inferred strands', () => {
  const { design, strands } = drawDesign([
    {
      corners: [
        [0, 0],
        [100, 0],
        [100, 50],
        [0, 50],
      ],
      strands: [
        [
          [0, 25],
          [50, 24],
          [100, 25],
        ],
      ],
    },
  ]);
  const segments = (changed: Design) =>
    traceAll(changed, strands).flatMap((group) => group.strips.map((strip) => strip.lengths.length));
  expect(segments(design)).toEqual([1]);

  const [group] = design.groups;
  const [def] = design.palette;
  if (group?.kind !== 'measured' || !def) throw new Error('Expected one tile');
  const ownStrands = specsFrom(
    [
      {
        start: { edge: 3, proportion: 0.5, angle: 0, point: [0, 25], crosses: false },
        end: { edge: 1, proportion: 0.5, angle: 0, point: [100, 25], crosses: false },
        corners: [[0, -1]],
      },
    ],
    4,
  );
  const tiles = group.tiles.map((tile) => ({ ...tile, ownStrands }));
  const withOwn: Design = { ...design, groups: [{ ...group, tiles }] };
  expect(segments(withOwn)).toEqual([1]);
  expect(segments({ ...withOwn, palette: [{ ...def, motif: { kind: 'infer' } }] })).toEqual([2]);
});

test('a tile without strands in the table has none', () => {
  const { design } = openStored(corpusText('starter/squares'));
  expect(traceAll(design, new Map()).map((group) => group.strips)).toEqual([[]]);
});
