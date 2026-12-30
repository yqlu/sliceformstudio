import { editorStore } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { GalleryDesigns } from './GalleryDesigns.tsx';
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
    <div className="mx-auto flex max-w-dialog-wide flex-col gap-10 px-4 py-6 column:px-8 column:py-8">
      {designs.length > 0 && (
        <section>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-heading">Pick up where you left off</h2>
            {designs.length > MAX_SHOWN && (
              <Button look="quiet" onClick={() => editorStore.getState().showDialog({ kind: 'openDesign' })}>
                Show all {designs.length}
              </Button>
            )}
          </div>
          <KeptDesigns designs={designs.slice(0, MAX_SHOWN)} />
        </section>
      )}
      <GalleryDesigns title="Explore a finished piece" level={2} />
      <section className="flex flex-col gap-6">
        <header className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="min-w-60 flex-1">
            <h2 className="font-semibold text-heading">Start your own</h2>
            <p className="text-ink-muted">Pick a template to begin.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={chooseFile}>Open a file</Button>
            <Button onClick={startEmpty}>Empty canvas</Button>
          </div>
        </header>
        <Starters />
      </section>
    </div>
  );
}
