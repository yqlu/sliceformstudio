import type { Affine } from '../geometry/space.ts';

/**
 * The inverse of a tile's placement, by elimination in the same steps as the legacy app's matrix library.
 *
 * Crop points are corners, edge midpoints and centres, so strands often start exactly on a crop line. There the
 * last bit decides which side of the line a point is on, and cutStrand keeps or loses a piece because of it.
 * `invert` gives the same matrix except for that last bit, and other strands go missing with it.
 */
export function canvasToTile({ a, b, c, d, e, f }: Affine<'tile', 'canvas'>): Affine<'canvas', 'tile'> {
  // Solve one row of the placement for x and use that to find y in the other. Start with the larger factor of x.
  const swapped = Math.abs(b) > Math.abs(a);
  const first = swapped ? { x: b, y: d, shift: f } : { x: a, y: c, shift: e };
  const second = swapped ? { x: a, y: c, shift: e } : { x: b, y: d, shift: f };

  const y = first.y / first.x;
  const shift = first.shift / first.x;
  const own = 1 / first.x;

  const pivot = second.y - y * second.x;
  const rowY = {
    first: -(own * second.x) / pivot,
    second: 1 / pivot,
    shift: (second.shift - shift * second.x) / pivot,
  };
  const rowX = {
    first: own - rowY.first * y,
    second: -(rowY.second * y),
    shift: shift - rowY.shift * y,
  };
  return swapped
    ? { a: rowX.second, b: rowY.second, c: rowX.first, d: rowY.first, e: -rowX.shift, f: -rowY.shift }
    : { a: rowX.first, b: rowY.first, c: rowX.second, d: rowY.second, e: -rowX.shift, f: -rowY.shift };
}
