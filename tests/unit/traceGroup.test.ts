import { expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { corpusText, type XY } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';
import { type DrawnTile, drawDesign } from '../support/traceDrawing.ts';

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
  // Three squares side by side. A strand rises by 2 px in the first one, and falls by as much in the last.
  const square = (left: number, ...strands: readonly (readonly XY[])[]): DrawnTile => ({
    corners: [
      [left, 0],
      [left + 100, 0],
      [left + 100, 100],
      [left, 100],
    ],
    strands,
  });
  const up: readonly XY[] = [
    [0, 52],
    [100, 50],
  ];
  const down: readonly XY[] = [
    [200, 50],
    [300, 52],
  ];
  const across: readonly XY[] = [
    [100, 50],
    [150, 49],
    [200, 50],
  ];
  const segments = ({ design, strands }: ReturnType<typeof drawDesign>) =>
    traceAll(design, strands).flatMap((group) => group.strips.map((strip) => strip.lengths.length));
  // Between tiles, the strip turns by 0.02, and the corner in the middle one is gone.
  const drawn = drawDesign([square(0, up), square(100, across), square(200, down)]);
  expect(segments(drawn)).toEqual([3]);
  const [first, middle, last] = drawn.design.palette;
  if (!first || !middle || !last) throw new Error('Expected three definitions');
  const palette = [first, { ...middle, motif: { kind: 'infer' } } as const, last];
  expect(segments({ ...drawn, design: { ...drawn.design, palette } })).toEqual([2]);
});

test('a tile without strands in the table has none', () => {
  const { design } = openStored(corpusText('starter/squares'));
  expect(traceAll(design, new Map()).map((group) => group.strips)).toEqual([[]]);
});
