import { newDesign, openFile } from '../actions/files.ts';
import { shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';

/** What to do first, for as long as there is nothing on the canvas. */
export function EmptyCanvas() {
  const isEmpty = useEditor((state) => shownDesign(state).groups.length === 0);
  const hasTiles = useEditor((state) => shownDesign(state).palette.length > 0);
  const opening = useEditor((state) => state.opening);
  if (!isEmpty) return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
      {opening !== null ? (
        <p role="status" className="text-ink-muted">
          Opening “{opening}”
        </p>
      ) : hasTiles ? (
        <p className="text-ink-muted">Drag a tile from the palette onto the canvas.</p>
      ) : (
        <>
          <div className="max-w-80">
            <h2 className="font-semibold text-title">Start a design</h2>
            <p className="mt-1 text-ink-muted">
              Start a new design, open one that you saved, or add the first tile yourself.
            </p>
          </div>
          <div className="pointer-events-auto flex flex-wrap justify-center gap-2">
            <Button look="main" onClick={newDesign.run}>
              New design
            </Button>
            <Button onClick={openFile.run}>Open a file</Button>
            <Button onClick={() => editorStore.getState().showDialog({ kind: 'newTile' })}>Add a tile</Button>
          </div>
        </>
      )}
    </div>
  );
}
