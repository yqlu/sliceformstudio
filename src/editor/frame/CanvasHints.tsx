import { assertNever } from '../../core/brand.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import { useHighlight } from '../canvas/highlights.ts';
import { waitingEdge } from '../canvas/joinable.ts';
import { sceneOf } from '../canvas/scene.ts';
import { isLastEdge, seamOf } from '../canvas/seams.ts';
import { selectionOf, shownDesign } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import type { Selection } from '../store/mode.ts';
import { ONLY_ONE_GROUP } from '../text/messages.ts';
import { partsLabel } from '../text/names.ts';
import { KeysLine, NextStep } from '../ui/hint.tsx';

/** What to do next with what is on the canvas. */
export const CanvasHints = () => (
  <>
    <JoiningHint />
    <SeamHint />
    <TilesHint />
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

/** While tiles of a group are selected: how to select more of them. */
function TilesHint() {
  const { index } = useEditor((state) => sceneOf(shownDesign(state)));
  const selection = useEditor(selectionOf);
  const under = useHighlight((now) => (now?.kind === 'moreTiles' ? now.tile : null));
  if (selection.kind !== 'group') return null;
  const { group, tiles = [], isSeveral } = selection;
  if (under && index.hasTile(under) && index.tile(under).group.id !== group)
    return <NextStep>{ONLY_ONE_GROUP}</NextStep>;
  // In a low window, the button that is on has to be enough.
  if (isSeveral) return <NextStep needsRoom>Tap more tiles, or a selected one to let go of it.</NextStep>;
  if (tiles.length === 0 || tiles.length === index.tiles(group).length) return null;
  return <NextStep forMouse>Shift-click selects more tiles.</NextStep>;
}

/** While someone says where to split a group: what that would be after a click, or what can be picked. */
function SeamHint() {
  const { index } = useEditor((state) => sceneOf(shownDesign(state)));
  const selection = useEditor(selectionOf);
  const next = useHighlight((now) => (now?.kind === 'seam' ? now : null));
  if (selection.kind !== 'seam') return null;
  const seam = next?.cut && seamOf(index, next.cut);
  if (!next?.cut || !seam) return <NextStep>Click more edges to change where it is cut.</NextStep>;
  const isLast = isLastEdge(index, selection, { ...next, cut: next.cut });
  const { sizes, unit } = partsLabel(seam);
  return <NextStep>{isLast ? 'A click takes these apart.' : `A click makes it ${sizes} ${unit}.`}</NextStep>;
}

function KeysHint() {
  const text = useEditor((state) => {
    const { index } = sceneOf(shownDesign(state));
    return state.design.groups.length > 0 ? keysFor(selectionOf(state), index) : null;
  });
  return text === null ? null : <KeysLine>{text}</KeysLine>;
}

function keysFor(selection: Selection, index: DesignIndex): string {
  switch (selection.kind) {
    case 'none':
    case 'tileDef':
    case 'paletteEdge':
      return 'G selects a group. The arrow keys move the view.';
    case 'group': {
      const { group, tiles = [] } = selection;
      if (index.tiles(group).length === 1)
        return 'The arrow keys move it, R turns it, E picks one of its edges, and G goes to the next group.';
      return tiles.length > 0
        ? 'T goes to the next tile, Shift and T selects one more, Shift and the arrow keys move the last one, and Enter detaches them.'
        : 'The arrow keys move it, R turns it, T selects one of its tiles, E picks one of its edges, B picks a joined edge to split it along, and G goes to the next group.';
    }
    case 'gap':
      return 'Enter fills it, Shift and Enter all gaps of this shape, and F goes to the next gap.';
    case 'seam':
      return 'B picks another edge, the arrow keys move it, Backspace lets go of it, and Enter splits the group.';
    case 'edge':
      return 'The arrow keys go to the edges that it fits, and E goes to the next edge of the group.';
    default:
      return assertNever(selection);
  }
}
