import { editorStore } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { KeptDesigns, useKeptDesigns } from './KeptDesigns.tsx';
import { chooseFile } from './openFile.ts';
import { Starters } from './Starters.tsx';
import { startEmpty } from './startEmpty.ts';

/** All others are in the dialog for opening. */
const MAX_SHOWN = 6;

/** Takes the place of the canvas until there is something to put on it. */
export function StartPage() {
  const designs = useKeptDesigns();
  return (
    <div className="mx-auto flex max-w-dialog-wide flex-col gap-6 px-4 py-6 column:px-8 column:py-8">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-60 flex-1">
          <h2 className="font-semibold text-heading">Start a design</h2>
          <p className="text-ink-muted">Pick a tiling. You can change everything about it later.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={chooseFile}>Open a file</Button>
          <Button onClick={startEmpty}>Empty canvas</Button>
        </div>
      </header>
      {designs.length > 0 && (
        <section>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Go on where you stopped</h3>
            {designs.length > MAX_SHOWN && (
              <Button look="quiet" onClick={() => editorStore.getState().showDialog({ kind: 'openDesign' })}>
                Show all {designs.length}
              </Button>
            )}
          </div>
          <KeptDesigns designs={designs.slice(0, MAX_SHOWN)} />
        </section>
      )}
      <Starters />
    </div>
  );
}
