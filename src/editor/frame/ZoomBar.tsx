import { Maximize, Minus, Plus } from 'lucide-react';
import { ActionButton } from '../actions/ActionButton.tsx';
import { keysLabel } from '../actions/keys.ts';
import { zoomIn, zoomOut, zoomToActualSize, zoomToFit } from '../actions/view.ts';
import { isAtStart } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { Tooltip } from '../ui/tooltip.tsx';

/** In a corner of the canvas. */
export function ZoomBar() {
  const isShown = !useEditor(isAtStart);
  const percent = `${Math.round(useEditor(({ design }) => design.view.a) * 100)}%`;
  if (!isShown) return null;
  return (
    <fieldset
      aria-label="Zoom"
      className="absolute bottom-3 left-3 flex rounded-control border border-line bg-popup"
    >
      <ActionButton action={zoomOut} icon={Minus} side="top" />
      <Tooltip text={zoomToActualSize.label} keys={keysLabel(zoomToActualSize)} side="top">
        <Button
          look="quiet"
          className="w-14 tabular-nums"
          aria-label={`${percent}. ${zoomToActualSize.label}`}
          onClick={zoomToActualSize.run}
        >
          {percent}
        </Button>
      </Tooltip>
      <ActionButton action={zoomIn} icon={Plus} side="top" />
      <ActionButton action={zoomToFit} icon={Maximize} side="top" />
    </fieldset>
  );
}
