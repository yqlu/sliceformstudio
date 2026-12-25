import { sameEdge } from '../../core/commands/edges.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';

let edge: EdgeRef | null = null;

/**
 * A join that was just made under the mouse doesn't react until that has been somewhere else. Otherwise the edge would turn
 * red at once, and a second click would break it again. null when the mouse has left it.
 */
export function setJustJoined(joined: EdgeRef | null): void {
  edge = joined;
}

export function isJustJoined(index: DesignIndex, other: EdgeRef): boolean {
  if (!edge) return false;
  const partner = index.partner(edge);
  // Both edges are in the same place, unless they were linked where they are.
  return sameEdge(edge, other) || (partner?.isLink === false && sameEdge(partner.edge, other));
}
