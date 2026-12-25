import { whenNeeded } from '../loading/whenNeeded.tsx';
import { isAtStart, shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';

const StartPage = whenNeeded(async () => (await import('../files/StartPage.tsx')).StartPage);

/** What to do first, for as long as there is nothing on the canvas. */
export function EmptyCanvas() {
  const isEmpty = useEditor((state) => shownDesign(state).groups.length === 0);
  const hasTiles = useEditor((state) => shownDesign(state).palette.length > 0);
  const isOpening = useEditor((state) => state.opening !== null);
  const isStarting = useEditor(isAtStart);
  const isTiles = useEditor(({ mode }) => mode.kind === 'tiles');
  if (!isEmpty || isOpening) return null;
  if (isStarting) {
    return (
      // The canvas is still behind it. At its edge there is room for the line that shows that the keyboard is there.
      <div className="absolute inset-0.75 overflow-y-auto bg-canvas">
        <StartPage />
      </div>
    );
  }
  if (!isTiles) return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-ink-muted">
      {hasTiles ? (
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
