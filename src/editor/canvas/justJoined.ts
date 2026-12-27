import { sameEdge } from '../../core/commands/edges.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import { DOUBLE_CLICK } from './PointerInput.ts';

let edge: EdgeRef | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let onOver = () => {};

/**
 * A join that was just made under the mouse doesn't react for as long as another click there would be the second half of a double
 * click. Otherwise that would break it again, and it would turn red at once for someone who is already on the way to the
 * next edge. After that, or once the mouse has been somewhere else, it is a join like any other. Of the two edges, this
 * takes the one that the mouse is on, because linked ones are apart. null when the mouse has left it.
 */
export function setJustJoined(underMouse: EdgeRef | null): void {
  clearTimeout(timer);
  edge = underMouse;
  if (!edge) return;
  timer = setTimeout(() => {
    edge = null;
    onOver();
  }, DOUBLE_CLICK);
}

/** For when a new join begins to react to a mouse that nobody has moved. Returns a function that stops it. */
export function whenJoinReacts(then: () => void): () => void {
  onOver = then;
  return () => {
    clearTimeout(timer);
    onOver = () => {};
  };
}

export function isJustJoined(index: DesignIndex, other: EdgeRef): boolean {
  const partner = edge && index.partner(edge);
  // Undo can have taken the join back.
  if (!edge || !partner) return false;
  // Both edges are in the same place, unless they were linked where they are.
  return sameEdge(edge, other) || (!partner.isLink && sameEdge(partner.edge, other));
}
