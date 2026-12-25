import * as fc from 'fast-check';
import { defined } from '../../src/core/brand.ts';
import type { CropPoint } from '../../src/core/model/design.ts';
import type { XY } from './recordings.ts';
import { type DrawnTile, drawDesign } from './traceDrawing.ts';

/** A place on the border of a unit square: the side, and how far along it. */
type Place = readonly [side: number, along: number];

/** Few positions, so that strands often meet at an edge, or miss each other. */
const place = fc.tuple(fc.nat(3), fc.constantFrom(0.2, 0.35, 0.5, 0.65, 0.8));
const strand = fc
  .record({
    start: place,
    end: place,
    corner: fc.option(fc.tuple(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 9 }))),
  })
  .filter(({ start, end }) => start[0] !== end[0]);
/** These return to their edge, some of them to the same place. Files can contain them. */
const loop = fc
  .record({
    side: fc.nat(3),
    from: fc.constantFrom(0.2, 0.35, 0.5),
    to: fc.constantFrom(0.5, 0.65, 0.8),
    corner: fc.tuple(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 9 })),
  })
  .map(({ side, from, to, corner }) => ({
    start: [side, from] as const,
    end: [side, to] as const,
    corner,
  }));

const SIZE = 50;
function drawSquare(
  left: number,
  top: number,
  strands: readonly { start: Place; end: Place; corner: XY | null }[],
): DrawnTile {
  const at = ([side, along]: Place): XY => {
    const near = along * SIZE;
    const points: readonly XY[] = [
      [near, SIZE],
      [0, near],
      [near, 0],
      [SIZE, near],
    ];
    const [x, y] = defined(points[side], 'side');
    return [left + x, top + y];
  };
  return {
    corners: [
      [left + SIZE, top + SIZE],
      [left, top + SIZE],
      [left, top],
      [left + SIZE, top],
    ],
    strands: strands.map(({ start, end, corner }) => [
      at(start),
      ...(corner ? [[left + corner[0] * 5, top + corner[1] * 5] as const] : []),
      at(end),
    ]),
  };
}

/** Squares in a grid with random strands, some of them not joined, and sometimes cropped. */
export const randomDesign = fc
  .record({
    columns: fc.integer({ min: 1, max: 3 }),
    tiles: fc.array(fc.array(fc.oneof({ weight: 5, arbitrary: strand }, loop), { maxLength: 4 }), {
      minLength: 1,
      maxLength: 6,
    }),
    unjoined: fc.array(fc.nat(20), { maxLength: 3 }),
    crop: fc.array(fc.tuple(fc.nat(5), fc.nat(3)), { maxLength: 5 }),
  })
  .map(({ columns, tiles, unjoined, crop }) => {
    let number = 0;
    const drawn = drawDesign(
      tiles.map((strands, t) => drawSquare((t % columns) * SIZE, Math.floor(t / columns) * SIZE, strands)),
      () => !unjoined.includes(number++),
    );
    const placed = drawn.design.groups[0]?.tiles ?? [];
    const points = crop.flatMap(([t, vertex]): readonly CropPoint[] => {
      const tile = placed[t];
      return tile ? [{ kind: 'vertex', tile: tile.id, vertex }] : [];
    });
    return { strands: drawn.strands, design: { ...drawn.design, crop: { enabled: true, points } } };
  });
