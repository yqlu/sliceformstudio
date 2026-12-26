import { spotsOf } from '../adjusting/spots.ts';
import { linePickOf } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { KeysLine, NextStep } from '../ui/hint.tsx';

/** What to do on the canvas, at the bottom of it. */
export function AdjustBars() {
  const { picked, at } = useEditor(linePickOf);
  const hasPoints = useEditor((state) =>
    spotsOf(state.design, state.adjusting, linePickOf(state)).some(({ point }) => point !== null),
  );
  return (
    <>
      {hasPoints && <NextStep>Filled points may move, the others stay. Pick one to change that.</NextStep>}
      <KeysLine>{keysFor(picked.length > 0, hasPoints, at?.kind)}</KeysLine>
    </>
  );
}

function keysFor(isPicked: boolean, hasPoints: boolean, at: 'line' | 'spot' | undefined): string {
  if (at === 'spot')
    return isPicked
      ? 'Enter says whether the point may move, the arrow keys move the end, and E goes to the next one.'
      : 'Enter says whether the point may move, and E goes to the next one.';
  const points = isPicked || hasPoints ? ' E goes to the points and ends.' : '';
  if (at === 'line') return `Enter picks this line, and the arrow keys go to the ones around it.${points}`;
  return `G goes to a line. The arrow keys move the view.${points}`;
}
