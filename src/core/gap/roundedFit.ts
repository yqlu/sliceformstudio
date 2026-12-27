import { defined } from '../brand.ts';
import { bestFit } from '../geometry/fit.ts';
import { sortedBy } from '../geometry/numeric.ts';
import { lieOnEachOther, placeLine } from '../geometry/segment.ts';
import { distance, type Line } from '../geometry/vector.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';

export interface RoundedFit {
  /** The side of the gap to join the tile by. */
  readonly side: number;
  /** px. How far the worst corner of the tile is from where it should be then. */
  readonly off: number;
}

/**
 * Tiles in measured groups only nearly fit, and it can make a difference which edge is joined first. This finds the one with
 * which all others come to lie on each other as well. `edges` are those around the gap, as their tiles have them, and `first`
 * is the edge of the tile that goes to the first of them. null if one is left over whichever is joined.
 */
export function roundedFit(
  shape: TileShape,
  first: number,
  edges: readonly Line<'group'>[],
): RoundedFit | null {
  const own = shapeEdges(shape);
  const lines = edges.map((_, i) => defined(own[(first + i) % own.length], 'edge'));
  const fits = edges.flatMap(([to, from], side): readonly RoundedFit[] => {
    const { place } = bestFit(defined(lines[side], 'edge'), [from, to]);
    const pairs = lines.map((line, i) => [placeLine(place, line), defined(edges[i], 'edge')] as const);
    if (!pairs.every(([line, edge]) => lieOnEachOther(line, edge))) return [];
    return [
      { side, off: Math.max(...pairs.map(([[a, b], [c, d]]) => Math.max(distance(a, d), distance(b, c)))) },
    ];
  });
  return sortedBy(fits, ({ off }) => off)[0] ?? null;
}
