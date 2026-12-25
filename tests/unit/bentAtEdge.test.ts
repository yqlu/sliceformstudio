// In tiles with simple angles, a ray of a motif often leads exactly to where another one starts. The strand then bends
// right at the edge. If the same tiles are typed with rounded numbers, it bends just before the edge. Strips have to run
// through the same strands either way.
import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex, tileDefId } from '../../src/core/brand.ts';
import { inferMotifs } from '../../src/core/commands/infer.ts';
import { exactLength, lengthValue, UNIT } from '../../src/core/exact/length.ts';
import { piFraction } from '../../src/core/exact/ring.ts';
import { openDesign } from '../../src/core/file/openDesign.ts';
import { saveDesign } from '../../src/core/file/saveDesign.ts';
import { roundTo, toRadians } from '../../src/core/geometry/numeric.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { cross, direction, distance, dot } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { centered, shapeVertices, walkPolygon } from '../../src/core/model/shape.ts';
import type { Motif, TileDef, TileShape } from '../../src/core/model/tile.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { mergeNearParallel } from '../../src/core/pattern/merge.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { type Strand, type StrandEnd, segmentsOf } from '../../src/core/pattern/strand.ts';
import { recognizeDesign } from '../../src/core/recognize/design.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { pathOf } from '../../src/core/trace/path.ts';
import { extendSections, sectionsOfPath } from '../../src/core/trace/sections.ts';
import type { Strip, StripLengths } from '../../src/core/trace/strip.ts';
import { idSource } from '../support/compare.ts';
import { type TracedWith, writtenLike } from '../support/sameStrips.ts';
import {
  around,
  goldenTriangles,
  halfRectangles,
  kitesAndDarts,
  type Tiling,
  TilingBuilder,
} from '../support/tilings.ts';
import { generatedStrands, traceAll } from '../support/trace.ts';

const root = (angle: number) => exactLength(0, [{ coeff: 1, angle: piFraction(angle, 180) }]);

const hankin = (angle: number, offset: number): Motif => ({ kind: 'hankin', angle: degrees(angle), offset });
/** From the middle of one side to that of another, at right angles to both. */
const upright = (from: number, to: number): Motif => ({
  kind: 'custom',
  templates: [
    {
      edges: {
        kind: 'manual',
        pairs: [{ start: edgeIndex(from, 3), end: edgeIndex(to, 3), flipped: false }],
      },
      startOffset: 0,
      endOffset: 0,
      symmetry: 'mirrorExtend',
      controlPoints: [{ x: 0, y: 0.3 }],
    },
  ],
});
const inFifths = [36, 72].flatMap((angle) => [0, 0.2].map((offset) => hankin(angle, offset)));

/** With motifs whose rays lead to where others start. */
const TILINGS: readonly {
  readonly name: string;
  readonly tiling: Tiling;
  readonly motifs: readonly Motif[];
}[] = [
  { name: 'kites and darts', tiling: kitesAndDarts(50), motifs: inFifths },
  { name: 'the triangles that are halves of them', tiling: goldenTriangles(60), motifs: inFifths },
  {
    name: 'halves of squares',
    tiling: halfRectangles(UNIT, root(45), 32),
    motifs: [hankin(45, 0), hankin(45, 0.2), upright(1, 2), upright(2, 0)],
  },
  {
    name: 'halves of rectangles',
    tiling: halfRectangles(root(30), exactLength(2), 32),
    motifs: [hankin(30, 0), hankin(30, 0.2), upright(1, 2)],
  },
];

const withMotif = (design: Design, motif: Motif): Design => ({
  ...design,
  palette: design.palette.map((def) => ({ ...def, motif })),
});

const endsIn = (strands: readonly Strand[]): readonly StrandEnd[] =>
  strands.flatMap(({ start, end }) => [start, end]);
const isBent = ({ bend }: StrandEnd): boolean => bend !== undefined;

/** The shape that comes out if someone types its sides with a few decimals, starting with any of them. */
function typed(shape: TileShape, decimals: number, first: number): TileShape {
  if (shape.kind !== 'exact') throw new Error('Not exact');
  const from = <T>(list: readonly T[], start: number) => [...list.slice(start), ...list.slice(0, start)];
  const corners = walkPolygon(
    from(shape.lengths, first).map((length) => roundTo(lengthValue(length), decimals)),
    from(shape.angles, first).map(({ num, den }) => (Math.PI * num) / den),
  ).slice(0, -1);
  return { kind: 'measured', vertices: centered(from(corners, corners.length - first)) };
}

const connections = (def: TileDef): string =>
  generateStrands(def)
    .map(({ start, end }) => `${start.edge}-${end.edge}`)
    .sort()
    .join();

/**
 * The design with typed shapes. If a ray just misses where another one starts, there are no strands at all. So sides are
 * typed in an order with which it doesn't.
 */
function buildTyped(tiling: Tiling, wanted: Design, decimals: number): Design {
  const shapes = wanted.palette.map((def) => {
    const options = shapeVertices(def.shape).map((_, first) => typed(def.shape, decimals, first));
    return defined(
      options.find((shape) => connections({ ...def, shape }) === connections(def)),
      'order in which to type the sides',
    );
  });
  const built = new TilingBuilder(tiling, shapes);
  built.addPiece([...tiling.tiles.keys()], around);
  return {
    ...built.design,
    palette: built.design.palette.map((def, i) => ({
      ...def,
      motif: defined(wanted.palette[i], 'tile').motif,
    })),
  };
}

function trace(design: Design): TracedWith {
  const strands = generatedStrands(design);
  return { design, strands, group: defined(traceAll(design, strands)[0], 'group') };
}

/** Where a strip has slits and creases, in px from its start. */
interface Paper {
  readonly closed: boolean;
  /** Including extensions, but not the tab of a loop. */
  readonly length: number;
  readonly slits: readonly number[];
  readonly creases: readonly number[];
}

/** px. Places this close to each other are the same. Typed tiles make strips a little longer or shorter. */
const ONE_PLACE = 0.3;

/** What the lengths of a strip say. */
function paperOf({ closed, lengths }: Strip, length: number): Paper {
  const [slits, creases]: [number[], number[]] = [[], []];
  let reached = 0;
  for (const [i, segment] of lengths.entries()) {
    for (const [j, piece] of segment.entries()) {
      reached += piece;
      const isLast = j === segment.length - 1;
      if (closed ? reached > length + ONE_PLACE : isLast && i === lengths.length - 1) continue;
      (isLast ? creases : slits).push(reached);
    }
  }
  // A strip on typed tiles can have a crease right in front of its end, where it does nothing.
  const isAtEnd = (at: number) => !closed && Math.min(at, length - at) < ONE_PLACE;
  return { closed, length, slits, creases: creases.filter((at) => !isAtEnd(at)) };
}

/** The line that a strip is drawn along. That of a loop comes back to its start. */
function middleLine({ design, group }: TracedWith, strip: Strip): readonly Point<'group'>[] {
  const placed = indexDesign(design).tiles(group.group);
  const tiles = placed.map((tile) => {
    const strands = defined(group.strands.get(tile.id), 'strands');
    return [tile.id, { placed: tile, strands, ends: [], endsBeforeCropping: [] }] as const;
  });
  const sections = sectionsOfPath(pathOf(strip, new Map(tiles)));
  const points = extendSections(sections, strip.extended, design.settings.extension).flat();
  return points
    .map(({ at }) => at)
    .filter((at, i) => i === 0 || distance(at, defined(points[i - 1], 'point').at) > 1e-3);
}

const lengthOf = (line: readonly Point<'group'>[]): number =>
  segmentsOf(line).reduce((sum, piece) => sum + distance(...piece), 0);

/** The creases that a strip needs to follow a line, wherever that turns by more than 4 degrees. */
function creasesFor(line: readonly Point<'group'>[], closed: boolean): Paper {
  const pieces = segmentsOf(line);
  let reached = 0;
  const creases = pieces.flatMap((piece, i) => {
    reached += distance(...piece);
    const next = pieces[i + 1] ?? (closed ? pieces[0] : undefined);
    if (!next) return [];
    const [before, after] = [direction(piece), direction(next)];
    return Math.abs(Math.atan2(cross(before, after), dot(before, after))) > 0.07 ? [reached] : [];
  });
  return { closed, length: lengthOf(line), slits: [], creases };
}

/**
 * Whether a strip has slits and creases where another one has them. Loops can start at different ones.
 *
 * With typed tiles, a strip that comes in at one side of an edge and leaves on the other in the same direction has two
 * creases there that undo each other. With exact ones it is straight.
 */
function isLike(exact: Paper, other: Paper): boolean {
  const { closed, length } = exact;
  const isLikeFrom = (start: number) => {
    const isNear = (at: number) => (place: number) => {
      const apart = Math.abs(at + start - place) % length;
      return Math.min(apart, closed ? length - apart : apart) < ONE_PLACE;
    };
    return (
      Math.abs(length - other.length) < ONE_PLACE &&
      exact.slits.length === other.slits.length &&
      exact.slits.every((at) => other.slits.some(isNear(at))) &&
      exact.creases.every((at) => other.creases.some(isNear(at))) &&
      other.creases.every(
        (at) =>
          exact.creases.some((crease) => isNear(crease)(at)) ||
          other.creases.filter(isNear(at - start)).length > 1,
      )
    );
  };
  const [first = 0] = [...exact.slits, ...exact.creases];
  return closed ? [...other.slits, ...other.creases].some((at) => isLikeFrom(at - first)) : isLikeFrom(0);
}

/** A slit can be right on a crease, but there is no paper between two creases, or behind the last one. */
function expectNoEmptyPieces(lengths: StripLengths): void {
  const isEmpty = (length: number | undefined) => length !== undefined && length < 1e-3;
  expect(lengths.some((segment) => segment.every(isEmpty))).toBe(false);
  expect(isEmpty(lengths[0]?.[0]) || isEmpty(lengths.at(-1)?.at(-1))).toBe(false);
}

/** Strips are 5 px wide by default. The sharpest corner of one has 36 degrees. */
const FARTHEST_CORNER = 2.61 / Math.sin(Math.PI / 10);

describe.each(TILINGS)('$name', ({ tiling, motifs }) => {
  const built = new TilingBuilder(tiling);
  built.addPiece([...tiling.tiles.keys()], around);

  test.each(motifs)('%j', (motif) => {
    const exact = withMotif(built.design, motif);
    expect(endsIn(exact.palette.flatMap(generateStrands)).some(isBent)).toBe(true);

    for (const decimals of [3, 4, 6]) {
      const typed = buildTyped(tiling, exact, decimals);
      const { design } = recognizeDesign(typed);
      expect(design.palette.map(({ shape }) => shape)).toEqual(tiling.shapes);
      expect(design.groups.map(({ kind }) => kind)).toEqual(['exact']);
      const [before, after] = [trace(typed), trace(design)];
      const { strips } = writtenLike(before, after, 0.4);
      expect(after.group.conflicts).toEqual([]);
      const outlines = outlineStrips(design, { ...after.group, strips });
      before.group.strips.forEach((strip, i) => {
        const same = defined(strips[i], 'strip');
        const line = middleLine(after, same);
        const paper = paperOf(same, lengthOf(line));
        const about = `${decimals} decimals, ${JSON.stringify([same.lengths, strip.lengths])}`;
        expect(isLike(paper, paperOf(strip, lengthOf(middleLine(before, strip)))), about).toBe(true);
        expect(isLike({ ...paper, slits: [] }, creasesFor(line, strip.closed)), about).toBe(true);
        expectNoEmptyPieces(same.lengths);
        const away = defined(outlines[i], 'outline')
          .flat()
          .map((corner) => Math.min(...segmentsOf(line).map((piece) => distanceToSegment(corner, piece))));
        expect(Math.max(...away)).toBeLessThan(FARTHEST_CORNER);
      });
    }
  });
});

test.each([
  { name: 'halves of kites and darts', tiling: goldenTriangles(60), motif: hankin(36, 0) },
  // With 15 degrees, a ray that starts at the rounded angle misses the middle of a side by 0.03 px.
  {
    name: 'halves of long rectangles',
    tiling: halfRectangles(
      exactLength(2, [{ coeff: 1, angle: piFraction(1, 6) }]),
      exactLength(0, [{ coeff: 2, angle: piFraction(1, 12) }]),
      72,
    ),
    motif: hankin(15, 0),
  },
])('an inferred tile among $name goes on where the strands of its neighbours bend', ({ tiling, motif }) => {
  const built = new TilingBuilder(tiling);
  built.addPiece([...tiling.tiles.keys()], around);
  const design = withMotif(built.design, motif);
  const index = indexDesign(design);
  const [group] = design.groups;
  if (group?.kind !== 'exact') throw new Error('Not exact');
  const inside = group.tiles.filter(({ id }) =>
    [0, 1, 2].every((edge) => index.partner({ tile: id, edge: edgeIndex(edge, 3) })),
  );
  expect(inside.length).toBeGreaterThan(20);
  for (const { id, def } of inside.slice(0, 10)) {
    // With the strands that all of its neighbours go on in, it gets those that it had.
    const { shape } = index.def(def);
    const inferred: TileDef = { id: tileDefId('inferred'), shape, motif: { kind: 'infer' } };
    const before: Design = {
      ...design,
      palette: [...design.palette, inferred],
      groups: [
        {
          ...group,
          tiles: group.tiles.map((tile) => (tile.id === id ? { ...tile, def: inferred.id } : tile)),
        },
      ],
    };
    const after = inferMotifs(before);
    if (!after.ok) throw new Error('Nothing to infer');
    const { ownStrands = [] } = indexDesign(after.value).tile(id).tile;
    const found = placeStrands(shape, ownStrands);
    expect(endsIn(found).some(isBent)).toBe(true);
    const described = (strands: readonly Strand[]) =>
      endsIn(strands)
        .map(({ edge, angle, bend }) => [edge, angle.toFixed(3), bend?.pieceAngle.toFixed(3)].join())
        .sort();
    expect(described(found)).toEqual(described(generateStrands(index.def(def))));
    // They are in the file as well, because the angle doesn't follow from anything else there.
    const opened = openDesign(saveDesign(after.value), idSource('opened'));
    if (!opened.ok) throw new Error(opened.error.kind);
    expect(
      opened.value.groups.flatMap(({ tiles }) => tiles.flatMap((tile) => tile.ownStrands ?? [])),
    ).toEqual(ownStrands);
  }
});

test('a bend at the edge is too slight to fold if a corner would be', () => {
  /** In a triangle with two angles that are `apart` degrees apart, and one of 60 degrees in the middle between them. */
  const bendsWhen = (apart: number) => {
    const angle = 60 - Math.abs(apart / 2);
    const [b, c] = [toRadians(60 + apart / 2), toRadians(60 - apart / 2)];
    const sides = [Math.sin(c), Math.sin(toRadians(60)), Math.sin(b)];
    const vertices = centered(walkPolygon(sides, [toRadians(60), b, c]).slice(0, -1));
    const shape: TileShape = { kind: 'measured', vertices };
    const strands = generateStrands({ id: tileDefId('triangle'), shape, motif: hankin(angle, 0) });
    const merged = mergeNearParallel(strands, shape);
    return [strands, merged].map((all) => endsIn(all).filter(isBent).length);
  };
  for (const side of [1, -1]) {
    expect(bendsWhen(4 * side)).toEqual([2, 0]);
    expect(bendsWhen(4.1 * side)).toEqual([2, 1]);
  }
});

test('a strip without extensions has no crease at its end, where the strand bends', () => {
  const tiling = goldenTriangles(10);
  const built = new TilingBuilder(tiling);
  built.addPiece([...tiling.tiles.keys()], around);
  const bent = withMotif(built.design, hankin(36, 0));
  const creases = (extension: number) => {
    const traced = trace({ ...bent, settings: { ...bent.settings, extension } });
    return traced.group.strips.map((strip) => {
      expect(strip.lengths.length - 1).toBe(
        creasesFor(middleLine(traced, strip), strip.closed).creases.length,
      );
      return strip.lengths.length - 1;
    });
  };
  const [without, plain] = [creases(0), creases(0.3)];
  expect(without.some((count, i) => count < defined(plain[i], 'strip'))).toBe(true);
});
