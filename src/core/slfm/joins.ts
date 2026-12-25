import { edgeIndex } from '../brand.ts';
import { lieOnEachOther, placeLine } from '../geometry/segment.ts';
import { type Affine, compose } from '../geometry/space.ts';
import type { Join, MeasuredGroup, MeasuredTile } from '../model/design.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';

/** Files list each join from both sides and don't say whether it is planar. null when an edge doesn't exist. */
export function importJoins(
  listed: readonly (readonly [readonly [number, number], readonly [number, number]])[],
  tiles: readonly { readonly tile: MeasuredTile; readonly shape: TileShape }[],
  toCanvas: Affine<'group', 'canvas'>,
): Pick<MeasuredGroup, 'planarJoins' | 'nonPlanarJoins'> | null {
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
  const planarJoins: Join[] = [];
  const nonPlanarJoins: Join[] = [];
  const done = new Set<string>();
  for (const [a, b] of listed) {
    if (done.has(a.join()) || done.has(b.join())) continue;
    if (partner.get(a.join())?.join() !== b.join() || partner.get(b.join())?.join() !== a.join()) continue;
    done.add(a.join()).add(b.join());
    const one = resolve(a);
    const other = resolve(b);
    if (!one || !other) return null;
    const isPlanar = lieOnEachOther(one.line, other.line);
    (isPlanar ? planarJoins : nonPlanarJoins).push({ a: one.ref, b: other.ref });
  }
  return { planarJoins, nonPlanarJoins };
}
