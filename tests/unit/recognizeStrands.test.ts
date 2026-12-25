// With an exact shape, a motif could make its strands in another order or the other way round, because the order depends
// on distances that are only equal up to rounding. None of the recorded designs does that, so these cases are made up.
import { describe, expect, test } from 'vitest';
import {
  colorGroupId,
  defined,
  degrees,
  hexColor,
  strandIndex,
  type TileId,
  tileDefId,
} from '../../src/core/brand.ts';
import { apply, compose, identity, invert, rotation, translation } from '../../src/core/geometry/space.ts';
import type { PaintedStrand } from '../../src/core/model/design.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { finishStrands, type Strand } from '../../src/core/pattern/strand.ts';
import { withExactTiles } from '../../src/core/recognize/apply.ts';
import { findSuccessors } from '../../src/core/recognize/strands.ts';
import type { TileReading } from '../../src/core/recognize/tile.ts';
import { openCorpus } from '../support/compare.ts';

const octagon: TileDef = {
  id: tileDefId('octagon'),
  shape: { kind: 'regular', sides: 8 },
  motif: { kind: 'hankin', angle: degrees(55), offset: 0.1 },
};
const strands = generateStrands(octagon);

/** The same strands, listed as `order` says. Those with a minus sign run the other way. */
function listed(order: readonly number[], shift = 0): readonly Strand[] {
  return finishStrands(
    order.map((n, i) => {
      const { vertices, start, end } = defined(strands[Math.abs(n) - 1], 'strand');
      const path = { start: { ...start, line: Number(start.edge) }, end: { ...end, line: Number(end.edge) } };
      const corners = vertices.slice(1, -1).map(({ x, y }) => ({ x: x + shift, y }));
      return n < 0
        ? { start: path.end, end: path.start, corners: corners.toReversed(), source: strandIndex(i) }
        : { ...path, corners, source: strandIndex(i) };
    }),
    shapeEdges(octagon.shape),
  );
}

describe('strands are found again', () => {
  const ORDER = [3, -1, 8, 2, -7, 5, -4, 6];

  test('in any order and direction', () => {
    expect(strands).toHaveLength(8);
    const successors = findSuccessors(strands, listed(ORDER), identity());
    expect(successors?.map(({ strand, reversed }) => (strand + 1) * (reversed ? -1 : 1))).toEqual([
      -2, 4, 1, -7, 6, 8, -5, 3,
    ]);
  });

  test('in a tile with another frame, and moved a little', () => {
    const toMeasured = compose(translation<'tile'>(3, -2), rotation<'tile'>(0.7));
    const inFrame = listed(ORDER, 0.2).map((strand) => ({
      ...strand,
      vertices: strand.vertices.map((vertex) => apply(invert(toMeasured), vertex)),
    }));
    expect(findSuccessors(strands, inFrame, toMeasured)).toEqual(
      findSuccessors(strands, listed(ORDER), identity()),
    );
    expect(findSuccessors(strands, inFrame, identity())).toBeNull();
  });

  test('unless one is missing or somewhere else', () => {
    expect(findSuccessors(strands, listed([1, 2, 3, 4, 5, 6, 7]), identity())).toBeNull();
    expect(findSuccessors(strands, listed([1, 2, 3, 4, 5, 6, 7, 7]), identity())).toBeNull();
    expect(findSuccessors(strands, listed(ORDER, 1), identity())).toBeNull();
    expect(findSuccessors([], [], identity())).toEqual([]);
  });

  test('if one has a corner where it starts, which is gone in an exact shape', () => {
    const [first, ...others] = strands;
    const { vertices, ...rest } = defined(first, 'strand');
    const [start, ...onwards] = vertices;
    const near = { x: defined(start, 'start').x + 0.01, y: defined(start, 'start').y };
    const withCorner = { ...rest, vertices: [defined(start, 'start'), near, ...onwards] };
    expect(findSuccessors([withCorner, ...others], strands, identity())).toEqual(
      strands.map((_, strand) => ({ strand, reversed: false })),
    );
  });
});

test('colors follow them, and parts of a strand are turned with it', () => {
  const { design } = openCorpus('starter/848');
  const [def] = design.palette;
  const placed = design.groups[0]?.tiles.filter((tile) => tile.def === def?.id) ?? [];
  const [one, own] = placed.map(({ id }) => id);
  if (!def || !one || !own) throw new Error('Not enough tiles');
  const reading: TileReading = {
    def: { ...def },
    shape: { kind: 'regular', sides: shapeVertices(def.shape).length },
    measured: shapeVertices(def.shape),
    toMeasured: identity(),
    moved: 0,
    successors: [
      { strand: strandIndex(2), reversed: true },
      { strand: strandIndex(0), reversed: false },
      { strand: strandIndex(1), reversed: true },
    ],
    keepsCorners: true,
  };
  const on = (tile: TileId, strand: number, part?: PaintedStrand['part']): PaintedStrand => ({
    tile,
    strand: strandIndex(strand),
    ...(part ? { part } : {}),
  });
  const red = { id: colorGroupId('red'), color: defined(hexColor('#f00'), 'color'), name: 'Red' };
  const groups = design.groups.map((group) => {
    if (group.kind !== 'measured') return group;
    return {
      ...group,
      tiles: group.tiles.map((tile) => (tile.id === own ? { ...tile, ownStrands: [] } : tile)),
    };
  });
  const strips = [
    [on(one, 0, [0, 0.3]), on(one, 1)],
    [on(one, 1, [0.2, 1]), on(one, 2)],
    [on(own, 0, [0, 0.3])],
  ];
  const changed = withExactTiles(
    { ...design, groups, colors: [{ ...red, strips }] },
    new Map([[def.id, reading]]),
    new Map(),
  );
  expect(changed.colors).toEqual([
    {
      ...red,
      strips: [
        [on(one, 2, [0.7, 1]), on(one, 0)],
        [on(one, 0, [0.2, 1]), on(one, 1)],
        // This tile has strands of its own, which stay as they are.
        [on(own, 0, [0, 0.3])],
      ],
    },
  ]);
});
