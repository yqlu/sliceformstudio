// Someone who picks an edge of a large group waits for an answer about each edge of the others, so no work may be wasted.
import { expect, test, vi } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { freeEdges } from '../../src/core/commands/edges.ts';
import { wouldOverlap } from '../../src/core/commands/wouldOverlap.ts';
import { overlap } from '../../src/core/geometry/overlap.ts';
import { apply } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import { EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { DesignIndex } from '../../src/core/model/designIndex.ts';
import { type Cell, SQUARE, squares } from '../support/squares.ts';

vi.mock('../../src/core/geometry/overlap.ts', { spy: true });
vi.mock('../../src/core/geometry/space.ts', { spy: true });
vi.mock('../../src/core/geometry/vector.ts', { spy: true });

test('two blocks of 900 squares: only looks at tiles along the outlines, at those nearby, and at each way to lie once', () => {
  const [side, outline, edges] = [30, 4 * 29, 4 * 30];
  const block = Array.from({ length: side * side }, (_, i): Cell => [i % side, Math.floor(i / side)]);
  // A shape that nothing is known about yet.
  const palette = [{ ...SQUARE, shape: { ...SQUARE.shape } }];
  const groups = [squares('one', block), squares('other', block)] as const;
  const index = new DesignIndex({ ...EMPTY_DESIGN, palette, groups });
  const [stays, comes] = groups.map(({ id }) => freeEdges(index, index.tiles(id)));
  const moving = defined(comes?.[0], 'edge').ref;
  expect(stays).toHaveLength(edges);
  for (const spy of [apply, distance, overlap]) vi.mocked(spy).mockClear();

  expect(defined(stays, 'edges').filter(({ ref }) => wouldOverlap(index, ref, moving))).toEqual([]);
  // Each tile along the outline is placed once for each edge. The rest is for the edges, and to get ready.
  const placed = edges * outline;
  expect(vi.mocked(apply).mock.calls.length).toBeLessThan(1.2 * placed);
  // Most of them are far from the other block.
  expect(vi.mocked(distance).mock.calls.length).toBeLessThan(placed);
  // Next to a square, there are few places where another one can touch it.
  expect(vi.mocked(overlap).mock.calls.length).toBeLessThan(40);
  console.log(
    vi.mocked(apply).mock.calls.length / placed,
    vi.mocked(distance).mock.calls.length / placed,
    vi.mocked(overlap).mock.calls.length,
  );
});
