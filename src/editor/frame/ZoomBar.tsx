import { Maximize, Minus, Plus } from 'lucide-react';
import { ActionButton } from '../actions/ActionButton.tsx';
import { keysLabel } from '../actions/keys.ts';
import { zoomIn, zoomOut, zoomToActualSize, zoomToFit } from '../actions/view.ts';
import { isAtStart } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { Tooltip } from '../ui/tooltip.tsx';

export function ZoomBar() {
  const isShown = !useEditor(isAtStart);
  const percent = `${Math.round(useEditor(({ view }) => view.a) * 100)}%`;
  // In 3D, what is near is larger than what is far away.
  const hasPercent = useEditor(({ mode }) => mode.kind !== 'paper');
  if (!isShown) return null;
  return (
    <fieldset
      aria-label="Zoom"
      className="pointer-events-auto flex rounded-control border border-line bg-popup"
    >
      <ActionButton action={zoomOut} icon={Minus} side="top" />
      {hasPercent && (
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
      )}
      <ActionButton action={zoomIn} icon={Plus} side="top" />
      <ActionButton action={zoomToFit} icon={Maximize} side="top" />
    </fieldset>
  );
}
