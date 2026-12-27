import { ImageDown } from 'lucide-react';
import { editorStore } from '../store/editorStore.ts';
import type { StripView } from '../tracing/stripView.ts';
import { Button } from '../ui/button.tsx';

/** The button that opens the dialog for pictures. At the bottom of the column, if that has room left. */
export const DownloadPicture = ({ view }: { readonly view: StripView }) => (
  <div className="mt-auto border-line border-t p-3">
    <Button
      className="w-full"
      disabled={view.strips.length === 0}
      onClick={() => editorStore.getState().showDialog({ kind: 'picture' })}
    >
      <ImageDown className="size-icon" aria-hidden />
      Download picture
    </Button>
  </div>
);
