import { lazy, Suspense } from 'react';
import { isAtStart, shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { loadPart } from './loadPart.ts';

const StartPage = lazy(() => loadPart(import('../files/StartPage.tsx').then((part) => part.StartPage)));

/** What to do first, for as long as there is nothing on the canvas. */
export function EmptyCanvas() {
  const isEmpty = useEditor((state) => shownDesign(state).groups.length === 0);
  const hasTiles = useEditor((state) => shownDesign(state).palette.length > 0);
  const opening = useEditor((state) => state.opening);
  const isStarting = useEditor(isAtStart);
  if (!isEmpty) return null;
  if (isStarting) {
    return (
      // The canvas is still behind it. At its edge there is room for the line that shows that the keyboard is there.
      <div className="absolute inset-0.75 overflow-y-auto bg-canvas">
        <Suspense>
          <StartPage />
        </Suspense>
      </div>
    );
  }
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-ink-muted">
      {opening !== null ? (
        <p role="status">Opening “{opening}”</p>
      ) : hasTiles ? (
        <p>Drag a tile from the palette onto the canvas.</p>
      ) : (
        <>
          <p>Add a tile, and then drag it onto the canvas.</p>
          <Button
            look="main"
            className="pointer-events-auto"
            onClick={() => editorStore.getState().showDialog({ kind: 'newTile' })}
          >
            Add a tile
          </Button>
        </>
      )}
    </div>
  );
}
