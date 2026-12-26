import type { ReactNode } from 'react';
import { changeCrop, switchCrops } from '../actions/crop.ts';
import { selectionOf } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { cropSwitch } from '../tracing/crops.ts';
import { Button } from '../ui/button.tsx';
import { Checkbox } from '../ui/checkbox.tsx';

/** Says why the motif ends in the middle of tiles. Whoever goes on building can turn that off for a while. */
export function CropBar() {
  const now = cropSwitch(useEditor(({ design }) => design));
  const hasSelection = useEditor((state) => selectionOf(state).kind !== 'none');
  if (!now) return null;
  return (
    <div
      className={`pointer-events-auto flex min-w-0 items-center rounded-control border border-line bg-popup column:mx-auto ${
        // Both bars together would cover most of a small canvas.
        hasSelection ? '@max-[27rem]:hidden' : ''
      }`}
    >
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the checkbox is inside the label */}
      <label className="flex h-control min-w-0 items-center gap-2 pl-3">
        <Checkbox label="Crop" isOn={now.isOn} isMixed={now.isMixed} onChange={switchCrops} />
        {/* As wide as the longer one, so that the switch stays under the pointer. */}
        <span className="grid min-w-0">
          <Text isShown={now.isOn}>
            <span className="@max-[27rem]:hidden">Outside the dashed line, the motif is cropped away</span>
            <span className="@min-[27rem]:hidden">Cropped at the dashed line</span>
          </Text>
          <Text isShown={!now.isOn}>The crop is turned off</Text>
        </span>
      </label>
      <Button look="quiet" onClick={changeCrop}>
        Change crop
      </Button>
    </div>
  );
}

const Text = ({ isShown, children }: { readonly isShown: boolean; readonly children: ReactNode }) => (
  <span className={`col-start-1 row-start-1 truncate ${isShown ? '' : 'invisible'}`}>{children}</span>
);
