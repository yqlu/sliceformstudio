import { assertNever } from '../../core/brand.ts';
import { waitingEdge } from '../canvas/joinable.ts';
import { selectionOf } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import type { Selection } from '../store/mode.ts';

/** A line of its own above the bars, which doesn't catch the pointer. */
const LINE = 'basis-full text-balance text-center text-ink-muted';
const TEXT = 'inline-block rounded-control bg-canvas/95 px-2 py-0.5';

/** What to do next with what is on the canvas. */
export const CanvasHints = () => (
  <>
    <JoiningHint />
    <KeysHint />
  </>
);

/** For as long as there are several tiles and none is joined. Once an edge waits, the bar for the selection goes on. */
function JoiningHint() {
  const isNeeded = useEditor((state) => {
    const { groups } = state.design;
    const isJoined = groups.some(({ tiles }) => tiles.length > 1);
    return groups.length > 1 && !isJoined && waitingEdge(selectionOf(state)) === null;
  });
  if (!isNeeded) return null;
  return (
    <p className={`${LINE} keyboard-on-canvas:hidden`}>
      <span className={TEXT}>Pick an edge of each tile to join them, or drag one edge onto the other.</span>
    </p>
  );
}

/** For those who got here with the keyboard. Screen readers read out the help of the canvas instead. */
function KeysHint() {
  const text = useEditor((state) => (state.design.groups.length > 0 ? keysFor(selectionOf(state)) : null));
  if (text === null) return null;
  return (
    <p aria-hidden className={`${LINE} hidden keyboard-on-canvas:block`}>
      <span className={TEXT}>{text}</span>
    </p>
  );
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
