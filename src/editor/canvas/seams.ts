import type { GroupId, TileId } from '../../core/brand.ts';
import { sameEdge } from '../../core/commands/edges.ts';
import { type Cut, type Seam, seamFor } from '../../core/commands/seam.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup } from '../../core/model/designIndex.ts';
import type { Selection } from '../store/mode.ts';
import type { JoinableEdges } from './joinable.ts';

export type PickedSeam = Extract<Selection, { kind: 'seam' }>;

/** What someone picks to say where a group is split. */
export type SeamTarget =
  { readonly kind: 'edge'; readonly edge: EdgeRef } | { readonly kind: 'tile'; readonly tile: TileId };

let recent: readonly { readonly index: DesignIndex; readonly cut: Cut; readonly seam: Seam | null }[] = [];

/** Kept while the same is asked again: every layer of a group asks for the seam and for the one after a click, and so does the bar. */
export function seamOf(index: DesignIndex, cut: Cut): Seam | null {
  const known = recent.find((other) => other.index === index && other.cut === cut);
  if (known) return known.seam;
  const seam = seamFor(index, cut);
  recent = [{ index, cut, seam }, ...recent.slice(0, 3)];
  return seam;
}

/**
 * What is picked after a click. Another click on the same lets go of it. Edges and tiles don't mix, and in another group, a new
 * seam begins. null if nothing is left.
 */
export function pickedAfter(index: DesignIndex, selection: Selection, target: SeamTarget): PickedSeam | null {
  const { id: group } = index.tile(target.kind === 'edge' ? target.edge.tile : target.tile).group;
  const before = selection.kind === 'seam' && selection.group === group ? selection.cut : null;
  const cut = cutAfter(index, before, target);
  return cut && { kind: 'seam', group, cut };
}

function cutAfter(index: DesignIndex, before: Cut | null, target: SeamTarget): Cut | null {
  if (target.kind === 'tile') {
    const picked = before?.kind === 'around' ? before.tiles : [];
    const others = picked.filter((tile) => tile !== target.tile);
    const tiles = others.length < picked.length ? others : [...picked, target.tile];
    return tiles.length > 0 ? { kind: 'around', tiles } : null;
  }
  const { edges: picked = [], shape = undefined } = before?.kind === 'along' ? before : {};
  const others = picked.filter((edge) => !isSameJoin(index, edge, target.edge));
  const edges = others.length < picked.length ? others : [...picked, target.edge];
  return edges.length > 0 ? { kind: 'along', edges, shape } : null;
}

/**
 * Whether a click that leads from one to the other picks the last edge that the seam still needed. Then there is nothing left to
 * choose. For tiles, nobody can know whether that was the last one, and letting go of something never breaks anything.
 */
export function isLastEdge(index: DesignIndex, before: Selection, { group, cut }: PickedSeam): boolean {
  if (cut.kind !== 'along') return false;
  const picked =
    before.kind === 'seam' && before.group === group && before.cut.kind === 'along' ? before.cut.edges : [];
  const seam = seamOf(index, cut);
  return cut.edges.length > picked.length && seam !== null && seam.joins.length === seam.picked.length;
}

/** Whichever of its two tiles a joined edge is named by. */
export const isSameJoin = (index: DesignIndex, a: EdgeRef, b: EdgeRef): boolean => {
  const partner = index.partner(a);
  return sameEdge(a, b) || (partner !== undefined && sameEdge(partner.edge, b));
};

export const isSameTarget = (index: DesignIndex, a: SeamTarget, b: SeamTarget): boolean =>
  a.kind === 'tile'
    ? b.kind === 'tile' && a.tile === b.tile
    : b.kind === 'edge' && isSameJoin(index, a.edge, b.edge);

/** All edges of a group that a seam can run along. */
export const seamEdges = (index: DesignIndex, group: GroupId): JoinableEdges => ({
  group: index.group(group),
  edges: index.joins(group).map(({ a }) => ({ ref: a, line: edgeInGroup(index, a) })),
});
