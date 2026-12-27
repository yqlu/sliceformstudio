import type { GroupId } from '../../core/brand.ts';
import { sameEdge } from '../../core/commands/edges.ts';
import { type Cut, type Seam, seamFor } from '../../core/commands/seam.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup } from '../../core/model/designIndex.ts';
import type { Selection } from '../store/mode.ts';
import type { JoinableEdges } from './joinable.ts';

export type PickedSeam = Extract<Selection, { kind: 'seam' }>;

let recent: readonly { readonly index: DesignIndex; readonly cut: Cut; readonly seam: Seam | null }[] = [];

/** Kept while the same is asked again: every layer of a group asks for the seam and for the one after a click, and so does the bar. */
export function seamOf(index: DesignIndex, cut: Cut): Seam | null {
  const known = recent.find((other) => other.index === index && other.cut === cut);
  if (known) return known.seam;
  const seam = seamFor(index, cut);
  recent = [{ index, cut, seam }, ...recent.slice(0, 3)];
  return seam;
}

/** The edges that a seam of this group goes through already. */
const pickedIn = (selection: Selection, group: GroupId): Cut =>
  selection.kind === 'seam' && selection.group === group ? selection.cut : { edges: [] };

/**
 * What is picked after a click on a joined edge. Another click on the same one lets go of it, and in another group, a new seam
 * begins. null if nothing is left.
 */
export function pickedAfter(index: DesignIndex, selection: Selection, edge: EdgeRef): PickedSeam | null {
  const { id: group } = index.tile(edge.tile).group;
  const { edges: picked, shape } = pickedIn(selection, group);
  const others = picked.filter((other) => !isSameJoin(index, other, edge));
  const edges = others.length < picked.length ? others : [...picked, edge];
  return edges.length > 0 ? { kind: 'seam', group, cut: { edges, shape } } : null;
}

/**
 * Whether a click that leads from one to the other picks the last edge that the seam still needed. Then there is nothing left to
 * choose. That is never too early: if a seam has two parts, no smaller number of its edges separates anything. Letting go of an
 * edge never breaks anything.
 */
export function isLastEdge(index: DesignIndex, before: Selection, { group, cut }: PickedSeam): boolean {
  const seam = seamOf(index, cut);
  const isMore = cut.edges.length > pickedIn(before, group).edges.length;
  return isMore && seam !== null && seam.joins.length === seam.picked.length;
}

/** Whichever of its two tiles a joined edge is named by. */
export const isSameJoin = (index: DesignIndex, a: EdgeRef, b: EdgeRef): boolean => {
  const partner = index.partner(a);
  return sameEdge(a, b) || (partner !== undefined && sameEdge(partner.edge, b));
};

/** All edges of a group that a seam can run along. */
export const seamEdges = (index: DesignIndex, group: GroupId): JoinableEdges => ({
  group: index.group(group),
  edges: index.joins(group).map(({ a }) => ({ ref: a, line: edgeInGroup(index, a) })),
});
