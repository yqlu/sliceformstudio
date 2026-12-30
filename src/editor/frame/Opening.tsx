import { LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEditor } from '../store/editorStore.ts';
import { usePaperReady } from '../tracing/shownPaper.ts';

/**
 * Says which design is on its way. Until it is there, the bar has the name of the one that is on the canvas, because that is
 * what Save saves. Then, 3D can take a moment of its own.
 */
export function Opening() {
  const name = useEditor((state) => state.opening);
  const isPaper = useEditor(({ mode }) => mode.kind === 'paper');
  const isReady = usePaperReady();
  if (name !== null) return <Wait key="design">Opening “{name}”</Wait>;
  if (!isPaper || isReady) return null;
  return (
    <Wait key="paper">
      {/* The box turns and not the drawing in it, so that browsers can go on with it while the page is busy. */}
      <span aria-hidden className="animate-spin text-ink-muted motion-reduce:animate-none">
        <LoaderCircle className="size-icon" />
      </span>
      Loading 3D
    </Wait>
  );
}

/** It isn't shown for the moment that most things take. */
const Wait = ({ children }: { readonly children: ReactNode }) => (
  <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
    <p
      role="status"
      className="flex items-center gap-2 rounded-popup bg-popup px-4 py-2.5 shadow-popup transition-opacity delay-200 starting:opacity-0"
    >
      {children}
    </p>
  </div>
);
