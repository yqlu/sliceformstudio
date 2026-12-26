import { assertNever } from '../../core/brand.ts';
import { waitingEdge } from '../canvas/joinable.ts';
import { selectionOf } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import type { Selection } from '../store/mode.ts';
import { KeysLine, NextStep } from '../ui/hint.tsx';

/** What to do next with what is on the canvas. */
export const CanvasHints = () => (
  <>
    <JoiningHint />
    <KeysHint />
  </>
);

/** For as long as there are several tiles and none is joined or linked. Once an edge waits, the bar for the selection goes on. */
function JoiningHint() {
  const isNeeded = useEditor((state) => {
    const { groups, links } = state.design;
    const isJoined = links.length > 0 || groups.some(({ tiles }) => tiles.length > 1);
    return groups.length > 1 && !isJoined && waitingEdge(selectionOf(state)) === null;
  });
  if (!isNeeded) return null;
  return <NextStep>Pick an edge of each tile to join them, or drag one edge onto the other.</NextStep>;
}

function KeysHint() {
  const text = useEditor((state) => (state.design.groups.length > 0 ? keysFor(selectionOf(state)) : null));
  return text === null ? null : <KeysLine>{text}</KeysLine>;
}

function keysFor({ kind }: Selection): string {
  switch (kind) {
    case 'none':
    case 'tileDef':
    case 'paletteEdge':
    case 'join':
      return 'G selects a group. The arrow keys move the view.';
    case 'group':
      return 'The arrow keys move it, R turns it, E picks one of its edges, and G goes to the next group.';
    case 'edge':
      return 'The arrow keys go to the edges that it fits, and E goes to the next edge of the group.';
    default:
      return assertNever(kind);
  }
}
