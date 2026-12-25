import type { GroupId } from '../../core/brand.ts';
import type { Affine } from '../../core/geometry/space.ts';
import { matrix } from '../drawing/paths.ts';

export interface LiftedGroup {
  readonly moveTo: (at: Affine<'group', 'canvas'>) => void;
  /** Back to where the design has it. Do this right before the command that moves it for good. */
  readonly putBack: () => void;
}

/**
 * Moves a group on the screen only, in front of the others and with its highlights, as often as the pointer moves. The
 * graphics card does that, so the size of the group doesn't matter, and React knows nothing of it.
 */
export function liftGroup(group: GroupId): LiftedGroup {
  const parts = [...document.querySelectorAll<SVGGElement>(`[data-group="${CSS.escape(group)}"]`)];
  const lower = parts.map(toFront);
  for (const { style } of parts) style.willChange = 'transform';
  return {
    moveTo: (at) => {
      for (const { style } of parts) style.transform = matrix(at);
    },
    putBack: () => {
      for (const putBack of lower) putBack();
      for (const { style } of parts) {
        style.transform = '';
        style.willChange = '';
      }
    },
  };
}

/** Returns what puts it back. React expects everything where it left it. */
function toFront(part: Element): () => void {
  const next = part.nextElementSibling;
  if (!next) return () => {};
  part.parentElement?.append(part);
  return () => {
    // Either can be gone if another design was opened in the meantime.
    if (part.isConnected && next.isConnected) next.before(part);
  };
}
