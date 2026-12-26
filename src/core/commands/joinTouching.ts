import { lieOnEachOther } from '../geometry/segment.ts';
import type { Design, EdgeRef, Group, Join } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { freeEdges, type PlacedEdge } from './edges.ts';
import { type CompletedGroup, completeExactly, exactIfPossible } from './exactGroups.ts';

/** Joins all edges of a group that lie on each other and have no partner. The design itself if there are none. */
export function joinTouching(design: Design): Design {
  const completed = completedGroups(design);
  if (completed.size === 0) return design;
  return { ...design, groups: design.groups.map((group) => completed.get(group)?.group ?? group) };
}

/** What joinTouching would join. Only a file can have such edges. */
export const missingJoins = (design: Design): readonly Join[] =>
  [...completedGroups(design).values()].flatMap(({ joins }) => joins);

function completedGroups(design: Design): ReadonlyMap<Group, CompletedGroup> {
  const index = indexDesign(design);
  return new Map(
    design.groups.flatMap((group): readonly (readonly [Group, CompletedGroup])[] => {
      // In an exact group, edges that lie on each other are joined.
      if (group.kind === 'exact') return [];
      const isLinked = (edge: EdgeRef) => index.partner(edge)?.isLink === true;
      const exact = completeExactly(group, design.palette, isLinked);
      if (exact) return [[group, exact]];
      const joins = touchingPairs(freeEdges(index, index.tiles(group.id)));
      if (joins.length === 0) return [];
      const joined = { ...group, joins: [...group.joins, ...joins] };
      return [[group, { group: exactIfPossible(joined, design.palette), joins }]];
    }),
  );
}

/** By where the edges are, within a pixel. */
function touchingPairs(edges: readonly PlacedEdge[]): readonly Join[] {
  const taken = new Set<PlacedEdge>();
  return edges.flatMap((edge, i): readonly Join[] => {
    if (taken.has(edge)) return [];
    const other = edges.slice(i + 1).find((next) => !taken.has(next) && lieOnEachOther(edge.line, next.line));
    if (!other) return [];
    taken.add(other);
    return [{ a: edge.ref, b: other.ref }];
  });
}
