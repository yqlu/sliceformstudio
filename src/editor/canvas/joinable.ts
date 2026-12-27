import { assertNever, type EdgeIndex, type TileDefId } from '../../core/brand.ts';
import type { Command, CommandError } from '../../core/commands/command.ts';
import { freeEdges, type PlacedEdge } from '../../core/commands/edges.ts';
import { joinProblem } from '../../core/commands/joinEdges.ts';
import { linkProblem } from '../../core/commands/linkEdges.ts';
import { distanceToSegment } from '../../core/geometry/segment.ts';
import { apply, invert, type Point } from '../../core/geometry/space.ts';
import type { EdgeRef, Group } from '../../core/model/design.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import type { Selection } from '../store/mode.ts';
import type { Precision } from './precision.ts';

/** An edge on the canvas, or one on a card of the palette, which stands for a new copy. */
export type PickedEdge = EdgeRef | { readonly def: TileDefId; readonly edge: EdgeIndex };

/** px on the screen. How near an edge a click has to be to join the edge that waits to it. */
export const CLICK_REACH: Readonly<Record<Precision, number>> = { fine: 14, coarse: 22 };
/**
 * The same for the pointer that lets go of an edge. In the legacy app it was 10 at 1:1 and less when zoomed out, so that it
 * was hard to hit in a large design.
 */
export const DROP_REACH: Readonly<Record<Precision, number>> = { fine: 18, coarse: 28 };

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
    case 'gap':
    case 'seam':
      return null;
    default:
      return assertNever(selection);
  }
}

export type JoinCommand = Extract<Command, { readonly kind: 'joinEdges' | 'linkEdges' }>;

/**
 * What happens when a picked edge meets another one. `linking` is the switch for joining without moving tiles. A new copy has
 * no place of its own to be linked from, so it always goes to the edge.
 */
export const joinCommand = (fixed: EdgeRef, picked: PickedEdge, linking: boolean): JoinCommand =>
  linking && 'tile' in picked
    ? { kind: 'linkEdges', link: { a: fixed, b: picked } }
    : { kind: 'joinEdges', fixed, moving: picked };

const problemWith = (index: DesignIndex, command: JoinCommand): CommandError | null =>
  command.kind === 'linkEdges' ? linkProblem(index, command.link) : joinProblem(index, command);

/** Edges of one group. */
export interface JoinableEdges {
  readonly group: Group;
  readonly edges: readonly PlacedEdge[];
}

interface Fitting {
  readonly joinable: readonly JoinableEdges[];
  /** Whether there are others that only don't fit because a group can't be cropped and have links. */
  readonly isKeptApart: boolean;
}

let last: { readonly key: readonly unknown[]; readonly fitting: Fitting } | null = null;

/** Kept until something else is asked, as while hovering. */
function fittingEdges(index: DesignIndex, picked: PickedEdge, linking: boolean): Fitting {
  const key = [index, picked, linking];
  if (last?.key.every((part, i) => part === key[i])) return last.fitting;
  let isKeptApart = false;
  const joinable = index.design.groups
    .map((group) => ({
      group,
      edges: freeEdges(index, index.tiles(group.id)).filter(({ ref }) => {
        const problem = problemWith(index, joinCommand(ref, picked, linking));
        isKeptApart ||= problem?.kind === 'croppedAndLinked';
        return problem === null;
      }),
    }))
    .filter(({ edges }) => edges.length > 0);
  last = { key, fitting: { joinable, isKeptApart } };
  return last.fitting;
}

/** All edges on the canvas that a picked one can be joined to. */
export const joinableEdges = (...asked: Parameters<typeof fittingEdges>): readonly JoinableEdges[] =>
  fittingEdges(...asked).joinable;

/** Whether nothing but a crop and links keeps a picked edge from being joined to anything. */
export function isKeptApartByCrop(...asked: Parameters<typeof fittingEdges>): boolean {
  const { joinable, isKeptApart } = fittingEdges(...asked);
  return joinable.length === 0 && isKeptApart;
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
