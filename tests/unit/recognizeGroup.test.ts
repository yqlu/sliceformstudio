import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  colorGroupId,
  defined,
  degrees,
  edgeIndex,
  groupId,
  hexColor,
  radians,
  strandIndex,
  tileId,
} from '../../src/core/brand.ts';
import { exactLength, lengthValue, UNIT } from '../../src/core/exact/length.ts';
import { piFraction } from '../../src/core/exact/ring.ts';
import { apply, compose, identity, rotation, scaling, translation } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import { type Design, EMPTY_DESIGN, type MeasuredGroup } from '../../src/core/model/design.ts';
import { edgeKey, indexDesign } from '../../src/core/model/designIndex.ts';
import { isKnown } from '../../src/core/model/exactShape.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import type { CustomTemplate, MeasuredShape, Motif } from '../../src/core/model/tile.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { recognizeDesign } from '../../src/core/recognize/design.ts';
import { namedStrips, recolorStrips } from '../../src/core/trace/recolor.ts';
import { typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { groupAt, mustRun, rebuild, tileAt } from '../support/commands.ts';
import { idSource, openCorpus, openExact } from '../support/compare.ts';
import { writtenLike } from '../support/sameStrips.ts';
import {
  beginningWith,
  goldenTriangles,
  halfRectangles,
  outwards,
  type Tiling,
  TilingBuilder,
  typedShape,
} from '../support/tilings.ts';
import { generatedStrands, traceAll } from '../support/trace.ts';

const SQUARE = ['', '[90,90,90,90]'] as const;
const rectangle = (length: number) => [`[${length},1,${length},1]`, ''] as const;
/** With this angle at vertices 1 and 3. */
const rhombus = (angle: number) => ['', `[${angle},${180 - angle},${angle},${180 - angle}]`] as const;

/** Tiles as the legacy app saves them after someone types them, and the first one on the canvas. */
function typedPalette(...tiles: readonly (readonly [lengths: string, angles: string])[]): Design {
  const newId = idSource('def');
  const palette = tiles.map(([lengths, angles]) => {
    const def = typedTileDef({ lengths, angles }, newId);
    if (!def.ok) throw new Error(JSON.stringify(def.error));
    const shape: MeasuredShape = { kind: 'measured', vertices: shapeVertices(def.value.shape) };
    return { ...def.value, shape };
  });
  const design = { ...EMPTY_DESIGN, palette };
  return mustRun(design, { kind: 'placeTile', def: defined(palette[0], 'tile').id, at: identity() }, newId);
}

/** Adds tiles to the group by joining them in measured positions. */
function join(
  design: Design,
  ...joins: readonly {
    readonly to: readonly [tile: number, edge: number];
    readonly add: readonly [def: number, edge: number];
  }[]
): Design {
  const newId = idSource('new');
  return joins.reduce((before, { to, add }) => {
    const onto = tileAt(before, 0, to[0]);
    const def = defined(before.palette[add[0]], 'tile');
    const sides = (of: typeof def) => shapeVertices(of.shape).length;
    const fixed = { tile: onto.id, edge: edgeIndex(to[1], sides(onto.def)) };
    const moving = { def: def.id, edge: edgeIndex(add[1], sides(def)) };
    return mustRun(before, { kind: 'joinEdges', fixed, moving, planar: true }, newId);
  }, design);
}

/** Six tiles around a hole that has the shape of a triangle, with sides of φ, φ and 1. */
function ringOfSix(phi: number): Design {
  const palette = typedPalette(rectangle(phi), rhombus(144), rhombus(108), SQUARE);
  return join(
    palette,
    { to: [0, 3], add: [1, 1] },
    { to: [1, 0], add: [0, 1] },
    { to: [2, 3], add: [2, 1] },
    { to: [3, 0], add: [3, 1] },
    { to: [4, 3], add: [2, 1] },
  );
}

/** The tiling in starter/kitesdarts, made of typed tiles that are joined one by one, as in the legacy app. */
function kitesAndDarts(phi: number): Design {
  const { palette } = typedPalette(
    [`[${phi},1,1,${phi}]`, '[72,144,72,72]'],
    [`[1,${phi},${phi},1]`, '[36,72,36,216]'],
  );
  const { design: file } = openCorpus('starter/kitesdarts');
  const typed = file.palette.map((def, i) => ({ ...def, shape: defined(palette[i], 'tile').shape }));
  return rebuild({ ...file, palette: typed }, idSource('new')).design;
}

/** Three squares in an L shape and one that closes the corner. */
const fourSquares = join(
  typedPalette(SQUARE),
  { to: [0, 1], add: [0, 3] },
  { to: [1, 2], add: [0, 0] },
  { to: [2, 3], add: [0, 1] },
);

/** 9 by 9 squares that are a little too far apart, or too close together. */
function chessboard(spacing: number): Design {
  const design = typedPalette(SQUARE);
  const [group] = design.groups;
  const [def] = design.palette;
  if (group === undefined || def === undefined) throw new Error('Empty');
  const idAt = (x: number, y: number) => tileId(`${x} ${y}`);
  const places = Array.from({ length: 81 }, (_, i) => [i % 9, Math.floor(i / 9)] as const);
  const across = (x: number, y: number, edge: number, onto: readonly [number, number], other: number) =>
    onto[0] < 9 && onto[1] < 9
      ? [
          {
            a: { tile: idAt(x, y), edge: edgeIndex(edge, 4) },
            b: { tile: idAt(...onto), edge: edgeIndex(other, 4) },
          },
        ]
      : [];
  const large: MeasuredGroup = {
    kind: 'measured',
    id: group.id,
    toCanvas: identity(),
    tiles: places.map(([x, y]) => ({
      id: idAt(x, y),
      def: def.id,
      toGroup: translation(50 * spacing * x, 50 * spacing * y),
    })),
    planarJoins: places.flatMap(([x, y]) => [
      ...across(x, y, 1, [x + 1, y], 3),
      ...across(x, y, 2, [x, y + 1], 0),
    ]),
    nonPlanarJoins: [],
  };
  return { ...design, groups: [large] };
}

const measuredGroup = (design: Design): MeasuredGroup => {
  const [group] = design.groups;
  if (group?.kind !== 'measured') throw new Error('Not measured');
  return group;
};
const withGroup = (design: Design, change: Partial<MeasuredGroup>): Design => ({
  ...design,
  groups: [{ ...measuredGroup(design), ...change }],
});
/** Which edges are joined, whatever the order. */
const joinNames = (design: Design): readonly string[] =>
  indexDesign(design)
    .joins(groupAt(design, 0))
    .map(({ a, b, planar }) => `${[edgeKey(a), edgeKey(b)].sort().join(' and ')} ${planar}`)
    .sort();
const reasonOf = (design: Design) => recognizeDesign(design).measured.get(groupAt(design, 0));

/** px. The largest distance between the same vertex of two designs with the same tiles. */
function farthestApart(a: Design, b: Design): number {
  const [one, other] = [indexDesign(a), indexDesign(b)];
  return Math.max(
    ...a.groups
      .flatMap((group) => one.tiles(group.id))
      .flatMap((tile) => {
        const same = other.tile(tile.id);
        const vertices = shapeVertices(same.def.shape);
        return shapeVertices(tile.def.shape).map((vertex, i) =>
          distance(
            apply(one.toCanvas(tile), vertex),
            apply(other.toCanvas(same), defined(vertices[i], 'vertex')),
          ),
        );
      }),
  );
}

describe('a group gets exact positions', () => {
  test('if all of its joins close', () => {
    const { design, measured } = recognizeDesign(fourSquares);
    expect(measured.size).toBe(0);
    const [group] = design.groups;
    expect(group).toMatchObject({ kind: 'exact', ring: { order: 2, denominator: 1 } });
    expect(group?.tiles.map(({ id }) => id)).toEqual(fourSquares.groups[0]?.tiles.map(({ id }) => id));
    expect(indexDesign(design).joins(groupAt(design, 0))).toHaveLength(4);
    expect(farthestApart(fourSquares, design)).toBeLessThan(1e-5);
  });

  test('wherever it is, and stays there', async () => {
    const { groups: plain } = recognizeDesign(ringOfSix(1.618034)).design;
    const pose = fc
      .tuple(...[4, 3000, 3000].map((max) => fc.double({ min: -max, max, noNaN: true })))
      .map(([angle = 0, x = 0, y = 0]) =>
        compose(translation<'canvas'>(x, y), rotation<'group', 'canvas'>(angle)),
      );
    await fc.assert(
      fc.property(pose, (toCanvas) => {
        const moved = withGroup(ringOfSix(1.618034), { toCanvas });
        const { design } = recognizeDesign(moved);
        expect(farthestApart(moved, design)).toBeLessThan(1e-4);
        const [group] = design.groups;
        expect(group).toEqual({ ...plain[0], toCanvas: group?.toCanvas });
      }),
      { numRuns: 50 },
    );
  });

  test('with the length that closes it, although another one is more likely', () => {
    // Rectangles and rhombuses close with any length. That it is φ only shows when all six are put together.
    const typed = ringOfSix(1.62);
    expect(indexDesign(typed).joins(groupAt(typed, 0))).toHaveLength(6);
    const { design, measured } = recognizeDesign(typed);
    expect(measured.size).toBe(0);
    const [{ shape } = { shape: undefined }] = design.palette;
    const phi = exactLength(0, [{ coeff: 1, angle: piFraction(1, 5) }]);
    expect(shape).toMatchObject({ kind: 'exact', lengths: [phi, exactLength(1), phi, exactLength(1)] });
    expect(farthestApart(typed, design)).toBeLessThan(0.15);

    // On its own, a rectangle is as long as it was typed.
    const alone = recognizeDesign(typedPalette(rectangle(1.62))).design.palette[0]?.shape;
    expect(alone?.kind === 'exact' && alone.lengths.map(lengthValue)).toEqual([1.62, 1, 1.62, 1]);
  });

  test('with that length also if another group comes first in which any length fits', () => {
    const typed = ringOfSix(1.62);
    const [first] = measuredGroup(typed).tiles;
    const copy = { ...defined(first, 'tile'), id: tileId('alone') };
    const alone = { ...measuredGroup(typed), id: groupId('alone'), tiles: [copy], planarJoins: [] };
    for (const groups of [
      [alone, ...typed.groups],
      [...typed.groups, alone],
    ]) {
      const { design, measured } = recognizeDesign({ ...typed, groups });
      expect(measured.size).toBe(0);
      expect(design.groups.map(({ id }) => id)).toEqual(groups.map(({ id }) => id));
      const shape = design.palette[0]?.shape;
      expect(shape?.kind === 'exact' && lengthValue(defined(shape.lengths[0], 'side'))).toBeCloseTo(
        1.618034,
        6,
      );
    }
  });

  test('however many tiles have a side of an uncertain length', () => {
    // A row of tiles with two readings each, and at its end a triangle that only fits if all of them are φ long.
    const corners = [90, 100, 80, 110, 70, 120, 60, 130, 50, 140].map(
      (angle) => ['[1.62,1,1.62,1]', `[${angle},${180 - angle},${angle},${180 - angle}]`] as const,
    );
    const row = join(
      typedPalette(...corners, ['[1.62,1,1.62]', '[72,72,36]']),
      ...corners.map((_, i) => ({ to: [i, 2] as const, add: [i + 1, 0] as const })),
    );
    const { design, measured } = recognizeDesign(row);
    expect(measured.size).toBe(0);
    for (const { shape } of design.palette) {
      expect(shape.kind === 'exact' && lengthValue(defined(shape.lengths[0], 'side'))).toBeCloseTo(
        1.618034,
        6,
      );
    }
  });

  test('with φ in place of 1.617 in a whole tiling of kites and darts', () => {
    const wanted = openExact('starter/kitesdarts');
    const design = kitesAndDarts(1.617);
    const recognized = recognizeDesign(design).design;
    expect(recognized.palette.map(({ shape }) => shape)).toEqual(wanted.palette.map(({ shape }) => shape));
    expect(recognized.groups.map(({ kind }) => kind)).toEqual(['exact']);
    const joins = (of: Design) => indexDesign(of).joins(groupAt(of, 0)).length;
    expect(joins(recognized)).toBe(joins(wanted));
    expect(farthestApart(design, recognized)).toBeGreaterThan(0.1);
  });

  test('with φ in place of 1.62, although that moves the outer tiles by 0.4 px', () => {
    const wanted = openExact('starter/kitesdarts');
    const design = kitesAndDarts(1.62);
    const recognized = recognizeDesign(design).design;
    expect(recognized.palette.map(({ shape }) => shape)).toEqual(wanted.palette.map(({ shape }) => shape));
    expect(recognized.groups.map(({ kind }) => kind)).toEqual(['exact']);
    expect(joinNames(recognized)).toEqual(joinNames(design));
    expect(farthestApart(design, recognized)).toBeCloseTo(0.4, 1);
  });

  test('with √2 for 1.41, √3 for 1.73 and φ for 1.62 in whole tilings, whichever side was typed last', () => {
    const root = (angle: number) => exactLength(0, [{ coeff: 1, angle: piFraction(angle, 180) }]);
    const tilings: readonly Tiling[] = [
      halfRectangles(UNIT, root(45), 18),
      halfRectangles(root(30), exactLength(2), 18),
      goldenTriangles(20),
    ];
    for (const tiling of tilings) {
      for (const first of [0, 1, 2]) {
        const { shapes, tiles } = beginningWith(tiling, first);
        const built = new TilingBuilder(
          { shapes, tiles },
          shapes.map((shape) => typedShape(shape, 2)),
        );
        built.addPiece([...tiles.keys()], outwards);
        const { design, measured } = recognizeDesign(built.design);
        expect(measured.size).toBe(0);
        expect(design.palette.map(({ shape }) => shape)).toEqual(shapes);
        expect(joinNames(design)).toEqual(joinNames(built.design));
        expect(farthestApart(built.design, design)).toBeLessThan(0.6);
      }
    }
  });

  test('with the lengths that fit onto the other tiles, if a tile closes in any size', () => {
    const triangle = ['[1.62,1.62,1.9]', '[72,54,54]'] as const;
    const sidesOf = (design: Design) => {
      const shape = recognizeDesign(design).design.palette[0]?.shape;
      return shape?.kind === 'exact' ? shape.lengths.map((length) => lengthValue(length).toFixed(4)) : [];
    };
    // Three simple sides are the most likely ones: φ, φ and a diagonal of a decagon.
    expect(sidesOf(typedPalette(triangle))).toEqual(['1.6180', '1.6180', '1.9021']);
    const onto = (lengths: string, angles: string) => {
      const design = join(typedPalette(triangle, [lengths, angles]), { to: [0, 0], add: [1, 0] });
      expect(recognizeDesign(design).measured.size).toBe(0);
      return sidesOf(design);
    };
    expect(onto('[1.62,1,1,1.62]', '[72,144,72,72]')).toEqual(['1.6180', '1.6180', '1.9021']);
    // This one doesn't close with φ.
    expect(onto('[1.62,0.5,1.12,0.5]', '[60,120,120,60]')).toEqual(['1.6200', '1.6200', '1.9044']);
  });

  test('if only the far ends of a large one move', () => {
    // 0.2% too large and 0.3% too small. From the middle to the square in the corner it is 283 px.
    for (const [design, by] of [
      [chessboard(1.002), 0.566],
      [chessboard(0.997), 0.849],
    ] as const) {
      const recognized = recognizeDesign(design).design;
      expect(recognized.groups[0]?.kind).toBe('exact');
      expect(joinNames(recognized)).toEqual(joinNames(design));
      expect(farthestApart(design, recognized)).toBeCloseTo(by, 3);
    }
  });

  test('with the lengths that move it less, if any fit', () => {
    const row = (count: number) =>
      join(
        typedPalette(rectangle(1.617)),
        ...Array.from({ length: count - 1 }, (_, i) => ({
          to: [i, 1] as const,
          add: [0, 3] as const,
        })),
      );
    const lengthIn = (design: Design) => {
      const { design: recognized } = recognizeDesign(design);
      expect(recognized.groups[0]?.kind).toBe('exact');
      const shape = recognized.palette[0]?.shape;
      return shape?.kind === 'exact' && lengthValue(defined(shape.lengths[0], 'side'));
    };
    // φ is more likely, but someone who puts 20 of them in a row can see that they aren't.
    expect(lengthIn(row(3))).toBeCloseTo(1.618034, 6);
    expect(lengthIn(row(20))).toBe(1.617);
  });
});

describe('a group stays measured, and nothing about it changes,', () => {
  /** The same as before, except that shapes which are the same to the last digit are written down exactly. */
  const expectUnchanged = (before: Design) => {
    const { design } = recognizeDesign(before);
    expect(design.groups[0]?.kind).toBe('measured');
    expect(measuredGroup(design).planarJoins).toEqual(measuredGroup(before).planarJoins);
    expect(measuredGroup(design).nonPlanarJoins).toEqual(measuredGroup(before).nonPlanarJoins);
    expect(farthestApart(before, design)).toBeLessThan(1e-5);
    expect(validateDesign(design)).toEqual([]);
  };

  test('if a tile has no exact shape', () => {
    const design = join(typedPalette(SQUARE, ['[1,1.23456,1,1.23456]', '']), { to: [0, 0], add: [1, 0] });
    const other = defined(design.palette[1], 'tile').id;
    expect(reasonOf(design)).toEqual({ kind: 'unknownShape', tiles: [{ def: other, problem: 'sides' }] });
    expectUnchanged(design);
    // The square is one anyway.
    expect(recognizeDesign(design).design.palette.map(({ shape }) => shape.kind)).toEqual([
      'regular',
      'measured',
    ]);
  });

  test('if a length is close to φ, but not close enough for the tiles to fit together', () => {
    const design = ringOfSix(1.61);
    const reason = reasonOf(design);
    expect(reason?.kind).toBe('gaps');
    expect(reason?.kind === 'gaps' && reason.joins).toHaveLength(1);
    expectUnchanged(design);
  });

  test('if two edges have nearly the same length. Then no tile is corrected either', () => {
    // The first tile is corrected to 0.76537 as long as nothing speaks against it, see gallery/medallion.
    const triangle = ['[1,0.7652,1]', '[67.5,67.5,45]'] as const;
    const alone = recognizeDesign(typedPalette(triangle)).design;
    expect(alone.palette[0]?.shape.kind).toBe('exact');
    expect(alone.groups[0]?.kind).toBe('exact');
    const design = join(typedPalette(triangle, rectangle(0.78)), { to: [0, 1], add: [1, 0] });
    expect(reasonOf(design)?.kind).toBe('gaps');
    expectUnchanged(design);
    expect(recognizeDesign(design).design.palette.map(({ shape }) => shape.kind)).toEqual([
      'measured',
      'exact',
    ]);
  });

  test('if the correction of its size adds up to too much', () => {
    // 1% too large and 0.4% too small.
    for (const [squares, by] of [
      [chessboard(1.01), 2.83],
      [chessboard(0.996), 1.13],
    ] as const) {
      const reason = reasonOf(squares);
      expect(reason?.kind === 'moved' && reason.by).toBeCloseTo(by, 1);
      expectUnchanged(squares);
    }
  });

  test('if a crop would cut off other strands, now that tiles move by 0.4 px', () => {
    const plain = kitesAndDarts(1.62);
    const points = [0, 5, 36].map((i) => ({ kind: 'center' as const, tile: tileAt(plain, 0, i).id }));
    const cropped: Design = { ...plain, crop: { enabled: true, points } };
    expect(reasonOf(cropped)?.kind).toBe('moved');
    expect(recognizeDesign(cropped).design.crop).toEqual(cropped.crop);
    expectUnchanged(cropped);
    // It is the crop that speaks against it, and not every crop does, see below.
    expect(reasonOf({ ...cropped, crop: { enabled: false, points } })).toBeUndefined();
  });

  test('if strips would go on in other strands', () => {
    // The strips of the rectangle arrive at right angles, and two strands of the triangle start there, at 72 and 108
    // degrees. Both fit equally well. One of them has a corner 0.001 px behind the edge, and because places are rounded,
    // it seems to start at 72.06 degrees. So the strip goes on in that one, until φ takes the place of 1.618.
    const typed = typedPalette(['[1.618,1,1]', '[36,108,36]'], rectangle(1.618));
    const straight: CustomTemplate = {
      edges: { kind: 'every', interval: 1, start: 0, span: 2 },
      startOffset: 0,
      endOffset: 0,
      symmetry: 'none',
      controlPoints: [],
    };
    const withMotifs = (design: Design): Design => ({
      ...design,
      palette: design.palette.map((def, i) => ({
        ...def,
        motif:
          i === 0
            ? { kind: 'hankin', angle: degrees(72), offset: 0 }
            : { kind: 'custom', templates: [straight] },
      })),
    });
    const design = withMotifs(join(typed, { to: [0, 0], add: [1, 0] }));
    const tiles = design.palette.map(({ id }) => ({ def: id, problem: 'motif' }));
    expect(reasonOf(design)).toEqual({ kind: 'unknownShape', tiles });
    expect(recognizeDesign(design).design).toEqual(design);
    // On its own, the triangle leads no strip anywhere else.
    expect(reasonOf(withMotifs(typed))).toBeUndefined();
  });

  test('if it would take too many numbers', () => {
    const sides = (n: number) =>
      ['', JSON.stringify(Array.from({ length: n }, () => 180 - 360 / n))] as const;
    const design = join(typedPalette(sides(16), sides(17)), { to: [0, 0], add: [1, 0] });
    expect(reasonOf(design)).toEqual({ kind: 'ringTooLarge' });
    expectUnchanged(design);
  });

  test('if not all of its tiles are connected by planar joins', () => {
    const { planarJoins } = measuredGroup(fourSquares);
    const [first] = fourSquares.groups[0]?.tiles ?? [];
    const loose = planarJoins.filter(({ a, b }) => a.tile !== first?.id && b.tile !== first?.id);
    const design = withGroup(fourSquares, { planarJoins: loose });
    expect(reasonOf(design)).toEqual({ kind: 'notConnected' });
    expectUnchanged(design);
  });

  test('if edges lie on each other and are not joined, because then they would be', () => {
    const { planarJoins } = measuredGroup(fourSquares);
    const [last] = planarJoins.slice(-1);
    const design = withGroup(fourSquares, { planarJoins: planarJoins.slice(0, -1) });
    const reason = reasonOf(design);
    expect(reason?.kind).toBe('notJoined');
    const ends = reason?.kind === 'notJoined' ? reason.joins.flatMap(({ a, b }) => [a, b]) : [];
    expect(new Set(ends)).toEqual(new Set([last?.a, last?.b]));
    expectUnchanged(design);
    // The same goes for edges that are joined as if they weren't in the same place.
    const nonPlanar = withGroup(design, { nonPlanarJoins: defined(last && [last], 'join') });
    expect(reasonOf(nonPlanar)?.kind).toBe('notJoined');
    expectUnchanged(nonPlanar);
  });

  test('if tiles are stacked', () => {
    // Once round the corner, and on top of the first tile.
    const { planarJoins, tiles } = measuredGroup(fourSquares);
    const [first, last] = [defined(tiles[0], 'first'), defined(tiles[3], 'last')];
    const copy = { ...first, id: defined(idSource('copy')(), 'id') as typeof first.id };
    const moved = planarJoins.map((join) => {
      const onCopy = (end: typeof join.a) => (end.tile === first.id ? { ...end, tile: copy.id } : end);
      const touchesLast = join.a.tile === last.id || join.b.tile === last.id;
      return touchesLast ? { a: onCopy(join.a), b: onCopy(join.b) } : join;
    });
    const design = withGroup(fourSquares, { tiles: [...tiles, copy], planarJoins: moved });
    expect(validateDesign(design)).toEqual([]);
    const reason = reasonOf(design);
    expect(reason?.kind === 'stacked' && reason.edges).toHaveLength(4);
    expectUnchanged(design);
  });

  test('if a tile is not where its joins say', () => {
    const { tiles } = measuredGroup(fourSquares);
    const shifted = (by: number) =>
      withGroup(fourSquares, {
        tiles: tiles.map((tile, i) =>
          i === 3 ? { ...tile, toGroup: compose(translation<'group'>(by, 0), tile.toGroup) } : tile,
        ),
      });
    expect(reasonOf(shifted(0.3))).toBeUndefined();
    const reason = reasonOf(shifted(0.6));
    expect(reason).toMatchObject({ kind: 'moved' });
    // The others give way a little.
    expect(reason?.kind === 'moved' && reason.by).toBeCloseTo(0.45, 1);
    expectUnchanged(shifted(0.6));
    const larger = withGroup(fourSquares, {
      tiles: tiles.map((tile) => ({ ...tile, toGroup: compose(scaling<'group'>(1.02), tile.toGroup) })),
    });
    expect(reasonOf(larger)?.kind).toBe('moved');
  });
});

describe('what is on a tile stays there', () => {
  /** A rhombus with a motif that has no symmetry, as if a file had it in another frame than its exact shape. */
  function turnedRhombus(motif: Motif): Design {
    const design = join(typedPalette(rhombus(72)), { to: [0, 0], add: [0, 2] });
    const by = rotation<'tile'>(1);
    return {
      ...design,
      palette: design.palette.map((def) => ({
        ...def,
        motif,
        turn: radians(3),
        shape: { kind: 'measured', vertices: shapeVertices(def.shape).map((vertex) => apply(by, vertex)) },
      })),
      groups: [
        {
          ...measuredGroup(design),
          tiles: measuredGroup(design).tiles.map((tile) => ({
            ...tile,
            toGroup: compose(tile.toGroup, rotation<'tile'>(-1)),
          })),
        },
      ],
    };
  }

  test('the way it is turned in the palette', () => {
    const before = turnedRhombus({ kind: 'none' });
    const { design } = recognizeDesign(before);
    expect(farthestApart(before, design)).toBeLessThan(1e-5);
    const [{ turn, shape } = { turn: undefined, shape: undefined }] = design.palette;
    expect(shape && isKnown(shape)).toBe(true);
    // 3 + 1, less a full turn.
    expect(turn).toBeCloseTo(4 - 2 * Math.PI, 6);
  });

  test('strands of its own', () => {
    const before = turnedRhombus({ kind: 'infer' });
    const [tile] = measuredGroup(before).tiles;
    const end = (edge: number) => ({ edge: edgeIndex(edge, 4), proportion: 0.5 });
    const strands = (x: number, y: number) => [
      { start: end(0), end: end(2), path: { kind: 'absolute' as const, points: [{ x, y }] } },
    ];
    const own = withGroup(before, {
      tiles: measuredGroup(before).tiles.map((other) =>
        other === tile ? { ...other, ownStrands: strands(10, 0) } : other,
      ),
    });
    const { design } = recognizeDesign(own);
    expect(design.groups[0]?.kind).toBe('exact');
    const [first, second] = design.groups[0]?.tiles ?? [];
    expect(second?.ownStrands).toBeUndefined();
    expect(first?.ownStrands).toHaveLength(1);
    const path = first?.ownStrands?.[0]?.path;
    const [corner] = path?.kind === 'absolute' ? path.points : [];
    const at = (of: Design, point: { x: number; y: number }) =>
      apply(indexDesign(of).toCanvas(tileAt(of, 0, 0)), point);
    expect(distance(at(design, defined(corner, 'corner')), at(own, { x: 10, y: 0 }))).toBeLessThan(1e-5);
  });

  test('colors', () => {
    const before = turnedRhombus({ kind: 'hankin', angle: degrees(50), offset: 0.1 });
    const tile = tileAt(before, 0, 1).id;
    const color = {
      id: colorGroupId('color'),
      color: defined(hexColor('#f00'), 'color'),
      name: 'Red',
      strips: [[{ tile, strand: strandIndex(1), part: [0, 0.25] as const }]],
    };
    const { design } = recognizeDesign({ ...before, colors: [color] });
    const [painted] = design.colors[0]?.strips[0] ?? [];
    const midway = (of: Design, strand: number, end: number) => {
      const placed = tileAt(of, 0, 1);
      const { vertices } = defined(generateStrands(placed.def)[strand], 'strand');
      return apply(indexDesign(of).toCanvas(placed), defined(vertices.at(end), 'vertex'));
    };
    const { strand, part } = defined(painted, 'strand');
    // The painted end of the strand is where it was.
    const end = part?.[0] === 0 ? 0 : -1;
    expect(part).toEqual(end === 0 ? [0, 0.25] : [0.75, 1]);
    expect(distance(midway(design, strand, end), midway(before, 1, 0))).toBeLessThan(1e-5);
  });
});

test('strips, colors and crop points stay where they are in a design whose tiles move by 0.4 px', () => {
  const plain = kitesAndDarts(1.62);
  const corners = [8, 17, 32, 53].map((i) => tileAt(plain, 0, i).id);
  const crop = { enabled: true, points: corners.map((tile) => ({ kind: 'center' as const, tile })) };
  const [uncolored] = traceAll({ ...plain, crop }, generatedStrands(plain));
  const strips = namedStrips(defined(uncolored, 'group')).map(({ strands }) => strands);
  const painted = strips.filter((_, i) => i % 3 !== 0);
  const colors = ['#ff0000', '#0000ff'].map((hex, c) => ({
    id: colorGroupId(hex),
    color: defined(hexColor(hex), 'color'),
    name: hex,
    strips: painted.filter((_, i) => i % 2 === c),
  }));
  const before: Design = { ...plain, crop, colors };
  const { design: after } = recognizeDesign(before);
  expect(after.groups[0]?.kind).toBe('exact');
  expect(farthestApart(before, after)).toBeGreaterThan(0.35);
  expect(after.crop).toEqual(crop);

  const [then, now] = [before, after].map((design) => {
    const strands = generatedStrands(design);
    return { design, strands, group: defined(traceAll(design, strands)[0], 'group') };
  });
  if (!then || !now) throw new Error('Not traced');
  const same = writtenLike(then, now, 0.6);
  expect(same.strips.length).toBeGreaterThan(10);
  const colorsOf = ({ colors: saved }: Design, group: typeof same) => {
    const found = recolorStrips(saved, [group]);
    const has = (index: number) => found.find(({ strips: own }) => own.some(({ strip }) => strip === index));
    return group.strips.map(({ index }) => has(index)?.color.color);
  };
  const wanted = colorsOf(before, then.group);
  expect(new Set(wanted).size).toBe(3);
  expect(colorsOf(after, same)).toEqual(wanted);
});

test('recognizing a design again changes nothing', () => {
  for (const before of [fourSquares, ringOfSix(1.62), ringOfSix(1.61)]) {
    const once = recognizeDesign(before);
    const twice = recognizeDesign(once.design);
    expect(twice).toEqual(once);
  }
});
