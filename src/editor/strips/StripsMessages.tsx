import { shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { stripViewOf } from './stripView.ts';

/** What to do first if there are no strips, and what screen readers say about the drawing and its keys. */
export function StripsMessages() {
  const { strips, colors, design } = stripViewOf(useEditor(shownDesign));
  const left = colors.at(-1)?.strips.length ?? 0;
  const hasTiles = design.groups.length > 0;
  return (
    <>
      <div className="sr-only">
        <p id="canvas-summary">{`${strips.length} ${strips.length === 1 ? 'strip' : 'strips'}, ${left} not painted`}</p>
        <p id="canvas-help">The arrow keys move the view.</p>
      </div>
      {strips.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-ink-muted">
          <p>
            {hasTiles
              ? 'None of these tiles has a motif, so there are no strips. Give them one with the pencil in the list of tiles.'
              : 'There are no strips yet. Put tiles on the canvas first.'}
          </p>
          <Button
            look="main"
            className="pointer-events-auto"
            onClick={() => editorStore.getState().setMode('tiles')}
          >
            Show tiles
          </Button>
        </div>
      )}
    </>
  );
}
