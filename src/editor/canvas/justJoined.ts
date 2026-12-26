import { sameEdge } from '../../core/commands/edges.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';

let edge: EdgeRef | null = null;

/**
 * A join that was just made under the mouse doesn't react until that has been somewhere else. Otherwise the edge would turn
 * red at once, and a second click would break it again. Of the two edges, it takes the one that the mouse is on, because
 * linked ones are apart. null when the mouse has left it.
 */
export function setJustJoined(underMouse: EdgeRef | null): void {
  edge = underMouse;
}

export function isJustJoined(index: DesignIndex, other: EdgeRef): boolean {
  const partner = edge && index.partner(edge);
  // Undo can have taken the join back.
  if (!edge || !partner) return false;
  // Both edges are in the same place, unless they were linked where they are.
  return sameEdge(edge, other) || (!partner.isLink && sameEdge(partner.edge, other));
}
