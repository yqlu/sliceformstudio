import { assertNever } from '../../core/brand.ts';
import { useHighlight } from '../canvas/highlights.ts';
import { waitingEdge } from '../canvas/joinable.ts';
import { sceneOf } from '../canvas/scene.ts';
import { isLastEdge, seamOf } from '../canvas/seams.ts';
import { selectionOf, shownDesign } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import type { Selection } from '../store/mode.ts';
import { partsLabel } from '../text/names.ts';
import { KeysLine, NextStep } from '../ui/hint.tsx';

/** What to do next with what is on the canvas. */
export const CanvasHints = () => (
  <>
    <JoiningHint />
    <SeamHint />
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

/** While someone says where to split a group: what that would be after a click, or what can be picked. */
function SeamHint() {
  const { index } = useEditor((state) => sceneOf(shownDesign(state)));
  const selection = useEditor(selectionOf);
  const next = useHighlight((now) => (now?.kind === 'seam' ? now : null));
  if (selection.kind !== 'seam') return null;
  const seam = next?.cut && seamOf(index, next.cut);
  if (!next?.cut || !seam)
    return <NextStep>Click more edges to cut along, or the tiles to take off.</NextStep>;
  const isLast = isLastEdge(index, selection, { ...next, cut: next.cut });
  return (
    <NextStep>{isLast ? 'A click takes these apart.' : `A click makes it ${partsLabel(seam)}.`}</NextStep>
  );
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
      return 'G selects a group. The arrow keys move the view.';
    case 'group':
      return 'The arrow keys move it, R turns it, E picks one of its edges, B picks a joined edge to break it along, and G goes to the next group.';
    case 'gap':
      return 'Enter fills it, Shift and Enter all gaps of this shape, and F goes to the next gap.';
    case 'seam':
      return 'B picks another edge and T a tile, the arrow keys move it, Backspace lets go of it, and Enter breaks the group.';
    case 'edge':
      return 'The arrow keys go to the edges that it fits, and E goes to the next edge of the group.';
    default:
      return assertNever(kind);
  }
}
