import { useEditor } from '../store/editorStore.ts';
import { CanvasHints } from './CanvasHints.tsx';
import { LinkingBar } from './LinkingBar.tsx';
import { SelectionBar } from './SelectionBar.tsx';
import { ZoomBar } from './ZoomBar.tsx';

/** At the bottom of the canvas. What doesn't fit beside the zoom goes above it. */
export const CanvasBars = () => (
  // biome-ignore lint/a11y/noStaticElementInteractions: a click on a button leaves the keyboard on the canvas
  <div
    className="@container pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap-reverse items-center gap-2"
    onMouseDown={(event) => event.preventDefault()}
  >
    <ZoomBar />
    <TileBars />
  </div>
);

function TileBars() {
  const isShown = useEditor(({ mode }) => mode.kind === 'tiles');
  return (
    isShown && (
      <>
        <LinkingBar />
        <SelectionBar />
        <CanvasHints />
      </>
    )
  );
}
