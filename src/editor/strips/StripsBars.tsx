import { pickedStripOf, shownDesign } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { allConflicts } from '../tracing/conflicts.ts';
import { stripViewOf } from '../tracing/stripView.ts';
import { KeysLine, NextStep } from '../ui/hint.tsx';
import { ConflictBar } from './ConflictBar.tsx';

/** What strip view has to say at the bottom of the canvas. */
export function StripsBars() {
  const view = stripViewOf(useEditor(shownDesign));
  if (view.strips.length === 0) return null;
  // The last color is for strips that aren't painted.
  const isPainted = view.colors.length > 1;
  const hasConflicts = allConflicts(view).length > 0;
  return (
    <>
      <ConflictBar view={view} />
      {/* On a small screen, both together would cover most of the canvas. */}
      {!isPainted && !hasConflicts && <PaintingHint />}
      <KeysHint />
    </>
  );
}

function PaintingHint() {
  const canPaint = useEditor(({ brush }) => brush !== null);
  return (
    <NextStep>
      {canPaint
        ? 'Pick a strip to paint it in the color that is marked in the list.'
        : 'Pick a color in the list, and then the strips to paint.'}
    </NextStep>
  );
}

function KeysHint() {
  const isPicked = useEditor((state) => pickedStripOf(state) !== null);
  return (
    <KeysLine>
      {isPicked
        ? 'Enter paints this strip, Backspace takes its color off, and G goes to the next one.'
        : 'G goes to a strip. The arrow keys move the view.'}
    </KeysLine>
  );
}
