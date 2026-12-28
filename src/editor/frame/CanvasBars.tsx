import { assertNever } from '../../core/brand.ts';
import { whenNeeded } from '../loading/whenNeeded.tsx';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { CanvasHints } from './CanvasHints.tsx';
import { CropBar } from './CropBar.tsx';
import { CropHints } from './CropHints.tsx';
import { LinkingBar } from './LinkingBar.tsx';
import { PaperHints } from './PaperHints.tsx';
import { SelectionBar } from './SelectionBar.tsx';
import { ZoomBar } from './ZoomBar.tsx';

const StripsBars = whenNeeded(
  async () => (await import('../strips/StripsBars.tsx')).StripsBars,
  () => editorStore.getState().setMode('tiles'),
);

const AdjustBars = whenNeeded(
  async () => (await import('../adjust/AdjustBars.tsx')).AdjustBars,
  () => editorStore.getState().setMode('tiles'),
);

/** At the bottom of the canvas. What doesn't fit beside the zoom goes above it. */
export const CanvasBars = () => (
  // biome-ignore lint/a11y/noStaticElementInteractions: a click on a button leaves the keyboard on the canvas
  <div
    data-canvas-bars
    className="@container pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap-reverse items-center gap-2 p-3"
    onMouseDown={(event) => event.preventDefault()}
  >
    <ZoomBar />
    <BarsOfMode />
  </div>
);

const TilesBars = () => (
  <>
    <LinkingBar />
    <CropBar />
    <SelectionBar />
    <CanvasHints />
  </>
);

function BarsOfMode() {
  const mode = useEditor((state) => state.mode.kind);
  switch (mode) {
    case 'tiles':
      return <TilesBars />;
    case 'strips':
      return <StripsBars />;
    case 'paper':
      return <PaperHints />;
    case 'adjust':
      return <AdjustBars />;
    case 'crop':
      return <CropHints />;
    default:
      return assertNever(mode);
  }
}
