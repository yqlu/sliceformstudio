import type { EdgeIndex, TileDefId } from '../../core/brand.ts';
import { assertNever } from '../../core/brand.ts';
import { freeEdges, type PlacedEdge } from '../../core/commands/edges.ts';
import { joinProblem } from '../../core/commands/joinEdges.ts';
import { distanceToSegment } from '../../core/geometry/segment.ts';
import { apply, invert, type Point } from '../../core/geometry/space.ts';
import type { EdgeRef, Group } from '../../core/model/design.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import type { Selection } from '../store/mode.ts';
import type { Precision } from './targets.ts';

/** An edge on the canvas, or one on a card of the palette, which stands for a new copy. */
export type PickedEdge = EdgeRef | { readonly def: TileDefId; readonly edge: EdgeIndex };

/** px on the screen. How near an edge a click has to be to join the edge that waits to it. */
export const CLICK_REACH: Readonly<Record<Precision, number>> = { fine: 10, coarse: 22 };
/**
 * The same for the pointer that lets go of an edge. In the legacy app it was 10 at 1:1 and less when zoomed out, so that it
 * was hard to hit in a large design.
 */
export const DROP_REACH: Readonly<Record<Precision, number>> = { fine: 14, coarse: 28 };

/** The edge that waits for the one to join it to. */
export function waitingEdge(selection: Selection): PickedEdge | null {
  switch (selection.kind) {
    case 'edge':
      return selection.edge;
    case 'paletteEdge':
      return selection;
    case 'none':
    case 'tileDef':
    case 'group':
    case 'join':
      return null;
    default:
      return assertNever(selection);
  }
}

/** Edges of one group. */
export interface JoinableEdges {
  readonly group: Group;
  readonly edges: readonly PlacedEdge[];
}

let last: { readonly key: readonly unknown[]; readonly found: readonly JoinableEdges[] } | null = null;

/** All edges on the canvas that a picked one can be joined to. Kept until something else is asked, as while hovering. */
export function joinableEdges(
  index: DesignIndex,
  picked: PickedEdge,
  planar: boolean,
): readonly JoinableEdges[] {
  const key = [index, picked, planar];
  if (last?.key.every((part, i) => part === key[i])) return last.found;
  const found = index.design.groups
    .map((group) => ({
      group,
      edges: freeEdges(index, index.tiles(group.id)).filter(
        ({ ref }) => !joinProblem(index, { fixed: ref, moving: picked, planar }),
      ),
    }))
    .filter(({ edges }) => edges.length > 0);
  last = { key, found };
  return found;
}

/** The one that is the nearest to a point, if any is within reach. */
export function nearestEdge(
  joinable: readonly JoinableEdges[],
  at: Point<'canvas'>,
  reach: number,
): EdgeRef | null {
  let [nearest, toNearest]: [EdgeRef | null, number] = [null, reach];
  for (const { group, edges } of joinable) {
    const point = apply(invert(group.toCanvas), at);
    for (const { ref, line } of edges) {
      const far = distanceToSegment(point, line);
      if (far < toNearest) [nearest, toNearest] = [ref, far];
    }
  }
  return nearest;
}
