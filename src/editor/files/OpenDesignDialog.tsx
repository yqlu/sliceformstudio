import { useRef } from 'react';
import { editorStore } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { GalleryDesigns } from './GalleryDesigns.tsx';
import { KeptDesigns, useKeptDesigns } from './KeptDesigns.tsx';
import { chooseFile } from './openFile.ts';

export function OpenDesignDialog() {
  const chooser = useRef<HTMLButtonElement>(null);
  const designs = useKeptDesigns();
  return (
    <Dialog
      title="Open a design"
      size="wide"
      onClose={() => editorStore.getState().showDialog(null)}
      initialFocus={chooser}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button ref={chooser} look="main" onClick={chooseFile}>
          Choose a file
        </Button>
        <p className="text-ink-muted pointer-coarse:hidden">or drop one anywhere on this page</p>
      </div>
      <h3 className="mt-6 font-semibold">Saved in this browser</h3>
      <p className="mb-1 text-ink-muted">
        {designs.length > 0
          ? 'The last designs that you touched. Save the ones you want to keep for good to your local filesystem.'
          : 'Nothing yet. Designs you make stay here, even if you leave without saving them.'}
      </p>
      <KeptDesigns designs={designs} />
      <div className="mt-6">
        <GalleryDesigns title="From the gallery" level={3} />
      </div>
    </Dialog>
  );
}
