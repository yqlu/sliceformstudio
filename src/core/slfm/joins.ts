import { edgeIndex } from '../brand.ts';
import { placeLine } from '../geometry/segment.ts';
import { type Affine, compose } from '../geometry/space.ts';
import { distance, type Line } from '../geometry/vector.ts';
import type { Join, MeasuredTile } from '../model/design.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { MEANT_TO_TOUCH } from '../tolerances.ts';

export interface ImportedJoins {
  readonly joins: readonly Join[];
  readonly links: readonly Join[];
}

/**
 * Files list each join from both sides and don't say whether it is a link, which only shows by where the edges are. null when
 * an edge doesn't exist.
 */
export function importJoins(
  listed: readonly (readonly [readonly [number, number], readonly [number, number]])[],
  tiles: readonly { readonly tile: MeasuredTile; readonly shape: TileShape }[],
  toCanvas: Affine<'group', 'canvas'>,
): ImportedJoins | null {
  const resolve = ([t, e]: readonly [number, number]) => {
    const placed = tiles[t];
    if (!placed) return null;
    const { tile, shape } = placed;
    const lines = shapeEdges(shape);
    const line = lines[e];
    if (!line) return null;
    return {
      ref: { tile: tile.id, edge: edgeIndex(e, lines.length) },
      line: placeLine(compose(toCanvas, tile.toGroup), line),
    };
  };
  const partner = new Map<string, readonly [number, number]>();
  for (const [a, b] of listed) {
    partner.set(a.join(), b);
    partner.set(b.join(), a);
  }
  const joins: Join[] = [];
  const links: Join[] = [];
  const done = new Set<string>();
  for (const [a, b] of listed) {
    if (done.has(a.join()) || done.has(b.join())) continue;
    if (partner.get(a.join())?.join() !== b.join() || partner.get(b.join())?.join() !== a.join()) continue;
    done.add(a.join()).add(b.join());
    const one = resolve(a);
    const other = resolve(b);
    if (!one || !other) return null;
    const isLink = gapBetween(one.line, other.line) >= MEANT_TO_TOUCH;
    (isLink ? links : joins).push({ a: one.ref, b: other.ref });
  }
  return { joins, links };
}

const gapBetween = (a: Line<'canvas'>, b: Line<'canvas'>): number =>
  Math.max(distance(a[0], b[1]), distance(a[1], b[0]));
