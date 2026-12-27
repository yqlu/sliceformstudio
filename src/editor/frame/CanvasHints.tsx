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
  return <NextStep>Click on two tile edges to join them, or drag one edge onto the other.</NextStep>;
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
      return 'The arrow keys move it, R turns it, E picks one of its edges, B breaks it along a seam, and G goes to the next group.';
    case 'gap':
      return 'Enter fills it, Shift and Enter all gaps of this shape, and F goes to the next gap.';
    case 'seam':
      return 'The arrow keys move the last edge, B picks another one, Backspace lets go of it, and Enter breaks the seam.';
    case 'edge':
      return 'The arrow keys go to the edges that it fits, and E goes to the next edge of the group.';
    default:
      return assertNever(kind);
  }
}
