import { sameEdge } from '../../core/commands/edges.ts';
import { type Seam, seamThrough } from '../../core/commands/seam.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup } from '../../core/model/designIndex.ts';
import type { Selection } from '../store/mode.ts';
import type { JoinableEdges } from './joinable.ts';

type PickedSeam = Extract<Selection, { kind: 'seam' }>;

let recent: readonly { readonly key: readonly unknown[]; readonly seam: Seam | null }[] = [];

/** Kept while the same is asked again: every layer of a group asks for the seam and for the one after a click, and the bar too. */
export function seamOf(index: DesignIndex, picked: readonly EdgeRef[]): Seam | null {
  const key = [index, ...picked];
  const known = recent.find(
    (other) => other.key.length === key.length && other.key.every((part, i) => part === key[i]),
  );
  if (known) return known.seam;
  const seam = seamThrough(index, picked);
  recent = [{ key, seam }, ...recent.slice(0, 3)];
  return seam;
}

/** Whichever of its two tiles a joined edge is named by. */
export const isSameJoin = (index: DesignIndex, a: EdgeRef, b: EdgeRef): boolean => {
  const partner = index.partner(a);
  return sameEdge(a, b) || (partner !== undefined && sameEdge(partner.edge, b));
};

/** What is picked after a click on a joined edge. One in another group begins another seam. */
export function pickedAfter(index: DesignIndex, selection: Selection, edge: EdgeRef): PickedSeam {
  const { id: group } = index.tile(edge.tile).group;
  const picked = selection.kind === 'seam' && selection.group === group ? selection.picked : [];
  const others = picked.filter((other) => !isSameJoin(index, other, edge));
  return { kind: 'seam', group, picked: others.length < picked.length ? others : [...picked, edge] };
}

/** All edges of a group that a seam can run along. */
export const seamEdges = (index: DesignIndex, { group }: PickedSeam): JoinableEdges => ({
  group: index.group(group),
  edges: index.joins(group).map(({ a }) => ({ ref: a, line: edgeInGroup(index, a) })),
});
