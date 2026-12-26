import { editorStore, useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';

/** Says so for as long as joining moves nothing, so that nobody wonders why tiles don't snap. The switch is in the menu. */
export function LinkingBar() {
  const isLinking = useEditor(({ switches }) => switches.linking);
  if (!isLinking) return null;
  return (
    <div className="pointer-events-auto flex min-w-0 items-center rounded-control border border-line bg-popup">
      <p className="min-w-0 truncate pl-3">Joining edges without moving tiles</p>
      <Button
        look="quiet"
        aria-label="Turn off joining edges without moving tiles"
        onClick={() => editorStore.getState().setSwitch('linking', false)}
      >
        Turn off
      </Button>
    </div>
  );
}
