// When commands give a group exact positions, and when they can't. That nothing else about the result depends on it is
// tested in commandsSame.test.ts.
import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex, radians, tileDefId, tileId } from '../../src/core/brand.ts';
import { ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import { exactLength, UNIT } from '../../src/core/exact/length.ts';
import { type ExactLength, piFraction, rotationStep } from '../../src/core/exact/ring.ts';
import { bestFit } from '../../src/core/geometry/fit.ts';
import { apply, compose, rotation, translation } from '../../src/core/geometry/space.ts';
import { distance, midpoint } from '../../src/core/geometry/vector.ts';
import { type Design, EMPTY_DESIGN, type ExactGroup } from '../../src/core/model/design.ts';
import { edgeInGroup, indexDesign } from '../../src/core/model/designIndex.ts';
import type { KnownShape } from '../../src/core/model/exactShape.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import type { TileShape } from '../../src/core/model/tile.ts';
import { uprightTurn } from '../../src/core/model/upright.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { type EdgeAt, edgeAt, groupAt, joinList, mustRun, tileAt } from '../support/commands.ts';
import { expectPoint, idSource, openExact } from '../support/compare.ts';
import { sizeOf } from '../support/exact.ts';

const newId = idSource('new');
const regular = (sides: number): KnownShape => ({ kind: 'regular', sides });
const angled = (angles: readonly number[], lengths: readonly ExactLength[]): KnownShape => ({
  kind: 'exact',
  angles: angles.map((angle) => piFraction(angle, 180)),
  lengths,
});
const rectangle = (length: ExactLength) => angled([90, 90, 90, 90], [length, UNIT, length, UNIT]);
/** With this angle at vertices 0 and 2. */
const rhomb = (angle: number) => angled([angle, 180 - angle, angle, 180 - angle], [UNIT, UNIT, UNIT, UNIT]);
/** A square around a square hole. A slit without any width leads there, so edges 5 and 10 are in the same place. */
const SLIT = angled(
  [90, 90, 90, 90, 90, 90, 90, 270, 270, 270, 180],
  [1, 3, 3, 3, 2, 1, 1, 1, 1, 1, 1].map((length) => exactLength(length)),
);
const measured = (shape: KnownShape): TileShape => ({ kind: 'measured', vertices: shapeVertices(shape) });

const defAt = (design: Design, i: number) => defined(design.palette[i], 'definition').id;
/** Each shape in the palette, and one tile of each on the canvas. */
function tiles(...shapes: readonly TileShape[]): Design {
  const palette = shapes.map((shape, i) => ({
    id: tileDefId(`def${i}`),
    shape,
    motif: { kind: 'none' as const },
  }));
  return palette.reduce<Design>(
    (design, { id }, i) =>
      mustRun(design, { kind: 'placeTile', def: id, at: translation(200 * i, 0) }, newId),
    { ...EMPTY_DESIGN, palette },
  );
}
const join = (design: Design, fixed: EdgeAt, moving: EdgeAt, planar = true): Design =>
  mustRun(
    design,
    { kind: 'joinEdges', fixed: edgeAt(design, fixed), moving: edgeAt(design, moving), planar },
    newId,
  );
/** Adds a tile from the palette to the first group. */
function add(design: Design, onto: readonly [tile: number, edge: number], def: number, edge: number): Design {
  const moving = { def: defAt(design, def), edge: edgeIndex(edge, 18) };
  return mustRun(
    design,
    { kind: 'joinEdges', fixed: edgeAt(design, [0, ...onto]), moving, planar: true },
    newId,
  );
}

const kinds = ({ groups }: Design) => groups.map(({ kind }) => kind);
const joinsAt = (design: Design, g = 0) => joinList(design, groupAt(design, g));
function exactGroup(design: Design, g = 0): ExactGroup {
  const group = design.groups[g];
  if (group?.kind !== 'exact') throw new Error('Not exact');
  return group;
}
const withGroup = (design: Design, change: Partial<ExactGroup>): Design => ({
  ...design,
  groups: [{ ...exactGroup(design), ...change }],
});

describe('a new tile', () => {
  test('is an exact group, in the smallest ring that it fits into', () => {
    const design = tiles(regular(5), rectangle(exactLength(3, [], 2)), rhomb(50));
    expect(design.groups.map((_, g) => exactGroup(design, g).ring)).toEqual([
      sizeOf(5),
      sizeOf(2, 2),
      sizeOf(18),
    ]);
  });

  test('has its middle where it was put, and is turned as in the palette', () => {
    const at = compose(translation<'canvas'>(300, -20), rotation<'group', 'canvas'>(0.7));
    for (const shape of [regular(5), regular(8), rectangle(exactLength(3, [], 2)), measured(regular(5))]) {
      const def = { id: tileDefId('def'), shape, motif: { kind: 'none' }, turn: radians(1.1) } as const;
      const design = mustRun(
        { ...EMPTY_DESIGN, palette: [def] },
        { kind: 'placeTile', def: def.id, at },
        newId,
      );
      expect(kinds(design)).toEqual([shape.kind === 'measured' ? 'measured' : 'exact']);
      for (const vertex of shapeVertices(shape)) {
        const { x, y } = apply(at, apply(rotation<'tile', 'group'>(uprightTurn(def)), vertex));
        const placed = apply(indexDesign(design).toCanvas(tileAt(design, 0, 0)), vertex);
        expectPoint(placed, [x, y], 1e-5, 'vertex');
      }
    }
  });

  test('is measured if it touches itself, because then two of its edges would count as joined', () => {
    const design = tiles(SLIT);
    expect(kinds(design)).toEqual(['measured']);
    expect(joinsAt(design)).toEqual([]);
    // They can still be joined by hand.
    expect(joinsAt(join(design, [0, 0, 5], [0, 0, 10]))).toEqual(['[[0,5],[0,10],true]']);
  });
});

describe('two exact groups become one', () => {
  test('in a ring that contains both', () => {
    const design = tiles(regular(3), regular(5), rectangle(exactLength(4, [], 3)));
    const two = join(design, [0, 0, 1], [1, 0, 2]);
    expect(exactGroup(two).ring).toEqual(sizeOf(15));
    expect(joinsAt(two)).toEqual(['[[0,1],[1,2],true]']);
    const three = join(two, [1, 0, 1], [0, 1, 0]);
    expect(exactGroup(three).ring).toEqual(sizeOf(30, 3));
    expect(joinsAt(three)).toEqual(['[[0,1],[2,0],true]', '[[1,1],[2,2],true]']);
  });

  test('and only the second one moves', () => {
    const before = tiles(regular(6), regular(6));
    const after = exactGroup(join(before, [0, 0, 1], [1, 0, 2]));
    expect(after.toCanvas).toEqual(exactGroup(before).toCanvas);
    expect(after.tiles[0]).toEqual(exactGroup(before).tiles[0]);
  });
});

/** Three squares around a corner that is still free, between edge 3 of the first and edge 2 of the last. */
const corner = (...others: readonly TileShape[]) =>
  add(add(tiles(regular(4), ...others), [0, 0], 0, 2), [1, 3], 0, 1);
const AROUND_CORNER = ['[[0,0],[1,2],true]', '[[1,3],[2,1],true]'];

test('a tile that fills a corner is joined on both sides', () => {
  const design = add(corner(), [0, 3], 0, 1);
  expect(joinsAt(design)).toEqual([...AROUND_CORNER, '[[0,3],[3,1],true]', '[[2,2],[3,0],true]'].sort());
  exactGroup(design);
});

describe('the result is measured, and the chosen edges are joined,', () => {
  test('if one of the groups is measured', () => {
    for (const shapes of [
      [regular(4), measured(regular(4))],
      [measured(regular(4)), regular(4)],
    ]) {
      const design = join(tiles(...shapes), [0, 0, 1], [1, 0, 2]);
      expect(kinds(design)).toEqual(['measured']);
      expect(joinsAt(design)).toEqual(['[[0,1],[1,2],true]']);
    }
  });

  test('if the edges are not exactly as long as each other. Their middles are in the same place then', () => {
    const design = join(tiles(regular(4), rectangle(exactLength(101, [], 100))), [0, 0, 0], [1, 0, 0]);
    expect(kinds(design)).toEqual(['measured']);
    expect(joinsAt(design)).toEqual(['[[0,0],[1,0],true]']);
    const index = indexDesign(design);
    const [a, b] = [edgeAt(design, [0, 0, 0]), edgeAt(design, [0, 1, 0])].map((edge) =>
      midpoint(edgeInGroup(index, edge)),
    );
    expect(distance(defined(a, 'middle'), defined(b, 'middle'))).toBeLessThan(1e-9);
  });

  test('if no ring is large enough for both', () => {
    const design = join(tiles(regular(11), regular(13)), [0, 0, 0], [1, 0, 0]);
    expect(kinds(design)).toEqual(['measured']);
    expect(joinsAt(design)).toEqual(['[[0,0],[1,0],true]']);
  });

  test('if a place would take larger numbers than a file can have', () => {
    const two = add(tiles(rectangle(exactLength(2 ** 39))), [0, 1], 0, 3);
    const three = add(two, [1, 1], 0, 3);
    expect(exactGroup(three).tiles.map(({ vertex0 }) => vertex0)).toEqual([
      [0, 0],
      [2 ** 39, 0],
      [2 ** 40, 0],
    ]);
    expect(kinds(add(three, [2, 1], 0, 3))).toEqual(['measured']);
  });

  test('if they stay where they are', () => {
    const design = join(tiles(regular(4), regular(4)), [0, 0, 0], [1, 0, 0], false);
    expect(kinds(design)).toEqual(['measured']);
    expect(joinsAt(design)).toEqual(['[[0,0],[1,0],false]']);
  });

  test('if other edges nearly lie on each other. They are joined as well, as before', () => {
    // An angle of 89 degrees leaves a gap of 0.9 px in the corner, and one of 88 degrees leaves 1.7 px.
    const nearly = add(corner(rhomb(89)), [0, 3], 1, 0);
    expect(kinds(nearly)[0]).toBe('measured');
    expect(joinsAt(nearly)).toEqual([...AROUND_CORNER, '[[0,3],[3,0],true]', '[[2,2],[3,3],true]'].sort());
    const apart = add(corner(rhomb(88)), [0, 3], 1, 0);
    expect(kinds(apart)[0]).toBe('exact');
    expect(joinsAt(apart)).toEqual([...AROUND_CORNER, '[[0,3],[3,0],true]'].sort());
  });

  test('if a tile comes to lie on another one, so that it would not be clear which is joined', () => {
    // The three squares go below another two, so the first of them lies on the second of those.
    const pair = add(tiles(regular(4)), [0, 3], 0, 1);
    const three = tiles(regular(4));
    const steps = add(add(three, [0, 0], 0, 2), [1, 1], 0, 3);
    const both: Design = { ...pair, groups: [...pair.groups, ...steps.groups] };
    expect(kinds(both)).toEqual(['exact', 'exact']);
    const design = join(both, [0, 0, 0], [1, 2, 2]);
    expect(kinds(design)).toEqual(['measured']);
    expect(joinsAt(design)).toEqual(
      ['[[0,3],[1,1],true]', '[[0,0],[4,2],true]', '[[2,0],[3,2],true]', '[[3,1],[4,3],true]'].sort(),
    );
    const [one, other] = [1, 2].map((t) => apply(tileAt(design, 0, t).toGroup, { x: 0, y: 0 }));
    expect(distance(defined(one, 'middle'), defined(other, 'middle'))).toBeLessThan(1e-6);
  });

  test('if an edge that is joined to one far away comes to lie on another one', () => {
    const linked = join(corner(), [0, 2, 2], [0, 0, 1], false);
    expect(kinds(linked)).toEqual(['exact']);
    const design = add(linked, [0, 3], 0, 1);
    expect(kinds(design)).toEqual(['measured']);
    expect(joinsAt(design)).toEqual([...AROUND_CORNER, '[[0,1],[2,2],false]', '[[0,3],[3,1],true]'].sort());
  });
});

/** Edges of a square that isn't turned, by where they are. */
const [TOP, RIGHT, BOTTOM, LEFT] = [0, 1, 2, 3] as const;

/**
 * Squares in an exact group, wherever their upper left corners are, in edge units with up to 2 decimals. Files can have
 * such groups. `links` are joins that aren't planar.
 */
function squaresAt(
  corners: readonly (readonly [x: number, y: number])[],
  links: readonly (readonly [readonly [tile: number, edge: number], readonly [tile: number, edge: number]])[],
): Design {
  const size = sizeOf(2, 100);
  const ring = ringOf(size.order);
  const design = tiles(regular(4));
  const def = defAt(design, 0);
  const placed = corners.map(([x, y]) => ({
    id: tileId(newId()),
    def,
    rotation: rotationStep(0, size.order),
    vertex0: ring.add(
      ring.times(ring.power(0), Math.round(x * 100)),
      ring.times(ring.power(1), Math.round(y * 100)),
    ),
  }));
  const apart = withGroup(design, { ring: size, tiles: placed });
  const nonPlanarJoins = links.map(([a, b]) => ({
    a: edgeAt(apart, [0, ...a]),
    b: edgeAt(apart, [0, ...b]),
  }));
  const linked = withGroup(apart, { nonPlanarJoins });
  expect(validateDesign(linked)).toEqual([]);
  return linked;
}

test('a merged group is not exact with some joins too many and as many missing', () => {
  // The new square goes between the first and the last. It touches the last exactly, but that is joined to another one,
  // and the one below only within half a pixel.
  const before = squaresAt(
    [
      [0, 0],
      [1, 1.01],
      [2, 0],
    ],
    [
      [
        [0, LEFT],
        [1, LEFT],
      ],
      [
        [1, RIGHT],
        [2, LEFT],
      ],
    ],
  );
  const design = add(before, [0, RIGHT], 0, LEFT);
  expect(kinds(design)).toEqual(['measured']);
  expect(joinsAt(design)).toEqual([
    `[[0,${RIGHT}],[3,${LEFT}],true]`,
    `[[0,${LEFT}],[1,${LEFT}],false]`,
    `[[1,${TOP}],[3,${BOTTOM}],true]`,
    `[[1,${RIGHT}],[2,${LEFT}],false]`,
  ]);
});

/** Two squares next to each other, joined as not planar at these edges. */
const halfPixelApart = (...links: readonly (readonly [number, number])[]): Design =>
  squaresAt(
    [
      [0, 0],
      [1.01, 0],
    ],
    links.map(([a, b]) => [
      [0, a],
      [1, b],
    ]),
  );

describe('joining two edges of one exact group', () => {
  test('keeps it exact with planar mode off', () => {
    const before = corner();
    const design = join(before, [0, 0, 2], [0, 2, 3], false);
    expect(exactGroup(design)).toEqual({
      ...exactGroup(before),
      nonPlanarJoins: [{ a: edgeAt(before, [0, 0, 2]), b: edgeAt(before, [0, 2, 3]) }],
    });
  });

  test('makes it measured with planar mode on, because then they only nearly touch', () => {
    const before = halfPixelApart([LEFT, RIGHT]);
    const design = join(before, [0, 0, RIGHT], [0, 1, LEFT]);
    expect(kinds(design)).toEqual(['measured']);
    expect(joinsAt(design)).toEqual([`[[0,${RIGHT}],[1,${LEFT}],true]`, `[[0,${LEFT}],[1,${RIGHT}],false]`]);
  });
});

test('moving a group changes nothing but its place on the canvas', () => {
  const before = openExact('gallery/rampart');
  const group = exactGroup(before);
  const toCanvas = compose(rotation<'canvas'>(1), group.toCanvas);
  const design = mustRun(before, { kind: 'transformGroup', group: group.id, toCanvas }, newId);
  expect(design.groups).toEqual([{ ...group, toCanvas }]);
});

describe('a copy', () => {
  const copyOf = (design: Design) => mustRun(design, { kind: 'copyGroup', group: groupAt(design, 0) }, newId);

  test('is exact too, and has the same joins of both kinds', () => {
    // It has joins that are not planar.
    const design = copyOf(openExact('gallery/rampart'));
    const [original, copy] = [exactGroup(design, 0), exactGroup(design, 1)];
    const places = ({ tiles: all }: ExactGroup) => all.map(({ id: _, ...tile }) => tile);
    expect(places(copy)).toEqual(places(original));
    expect(new Set(design.groups.flatMap((group) => group.tiles.map(({ id }) => id))).size).toBe(
      2 * original.tiles.length,
    );
    expect(copy.nonPlanarJoins).toHaveLength(8);
    expect(joinsAt(design, 1)).toEqual(joinsAt(design, 0));
  });

  test('is measured if edges that nearly touch are joined as not planar, because in a copy they are planar', () => {
    const design = copyOf(halfPixelApart([RIGHT, LEFT]));
    expect(kinds(design)).toEqual(['exact', 'measured']);
    expect(joinsAt(design, 0)).toEqual([`[[0,${RIGHT}],[1,${LEFT}],false]`]);
    expect(joinsAt(design, 1)).toEqual([`[[0,${RIGHT}],[1,${LEFT}],true]`]);
    // The others stay as they are.
    const both = copyOf(halfPixelApart([RIGHT, LEFT], [LEFT, RIGHT]));
    expect(joinsAt(both, 1)).toEqual([`[[0,${RIGHT}],[1,${LEFT}],true]`, `[[0,${LEFT}],[1,${RIGHT}],false]`]);
  });
});

describe('breaking an edge', () => {
  const breakAt = (design: Design, edge: EdgeAt) =>
    mustRun(design, { kind: 'breakEdge', edge: edgeAt(design, edge) }, newId);

  test('leaves two exact groups', () => {
    const before = add(corner(), [0, 3], 0, 1);
    const design = breakAt(before, [0, 0, 3]);
    expect(kinds(design)).toEqual(['exact', 'exact']);
    expect(design.groups.map((_, g) => joinsAt(design, g))).toEqual([[], AROUND_CORNER]);
  });

  test('gives a group exact positions again once the tile that prevented them is gone', () => {
    const before = add(corner(measured(regular(4))), [0, 3], 1, 0);
    expect(kinds(before)[0]).toBe('measured');
    const design = breakAt(before, [0, 0, 3]);
    expect(kinds(design).slice(-1)).toEqual(['exact']);
    expect(joinsAt(design, design.groups.length - 1)).toEqual(AROUND_CORNER);
  });

  test('gives both groups exact positions again if they were linked where they are', () => {
    const before = add(tiles(regular(4), regular(6)), [0, 1], 1, 2);
    const linked = join(before, [0, 0, 3], [1, 0, 4], false);
    expect(kinds(linked)).toEqual(['measured']);
    const design = breakAt(linked, [0, 0, 3]);
    // The square and the hexagon next to it come last now.
    expect(design.groups.map((_, g) => exactGroup(design, g).ring)).toEqual([sizeOf(3), sizeOf(6)]);
    expect(joinsAt(design, 1)).toEqual(joinsAt(before, 0));
    // They went the same way.
    const vertices = (at: Design, group: number) =>
      [0, 1].flatMap((t) => {
        const tile = tileAt(at, group, t);
        return shapeVertices(tile.def.shape).map((v) => apply(indexDesign(at).toCanvas(tile), v));
      });
    expect(bestFit(vertices(before, 0), vertices(design, 1)).farthest).toBeLessThan(1e-5);
  });

  test('of a tile that is joined to itself takes away that join, whichever kind it is', () => {
    const linked = join(tiles(regular(4)), [0, 0, 0], [0, 0, 2], false);
    const alone = breakAt(linked, [0, 0, 2]);
    expect(kinds(alone)).toEqual(['exact']);
    expect(joinsAt(alone)).toEqual([]);

    // Files can have a tile that touches itself in an exact group.
    const both = tiles(regular(4), SLIT);
    const [square] = exactGroup(both).tiles;
    const design = withGroup(both, { tiles: [{ ...defined(square, 'tile'), def: defAt(both, 1) }] });
    expect(joinsAt(design)).toEqual(['[[0,5],[0,10],true]']);
    const open = breakAt(design, [0, 0, 10]);
    expect(kinds(open)).toEqual(['measured']);
    expect(joinsAt(open)).toEqual([]);
  });
});

test('new motifs and inferred strands leave exact groups exact', () => {
  const before = openExact('old/decagons_infer_v02');
  const places = (design: Design) =>
    design.groups.map((_, g) => exactGroup(design, g).tiles.map(({ ownStrands: __, ...tile }) => tile));
  const inferred = mustRun(before, { kind: 'inferMotifs' }, newId);
  expect(places(inferred)).toEqual(places(before));
  const star = { kind: 'star', angle: degrees(60), depth: 1 } as const;
  const motifs = before.palette.map(({ id: def }) => ({ def, motif: star }));
  expect(places(mustRun(inferred, { kind: 'setMotifs', motifs }, newId))).toEqual(places(before));
});
