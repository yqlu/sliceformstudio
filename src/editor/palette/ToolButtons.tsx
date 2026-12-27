import { Crop, Equal, type LucideIcon } from 'lucide-react';
import { openTool } from '../actions/tools.ts';
import { shownDesign } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { Tooltip } from '../ui/tooltip.tsx';

/** What there is to do with a design besides placing tiles. */
export const ToolButtons = () => (
  <div className="flex shrink-0 flex-col border-line px-2 pb-2 column:border-t column:pt-2">
    <ToolButton
      tool="adjust"
      label="Adjust lines"
      icon={Equal}
      help="Optimize the motifs to impose geometric constraints"
    />
    <ToolButton tool="crop" label="Crop" icon={Crop} help="Define a cropped outline to the tiling" />
  </div>
);

interface ToolButtonProps {
  readonly tool: Parameters<typeof openTool>[0];
  readonly label: string;
  readonly icon: LucideIcon;
  readonly help: string;
}

function ToolButton({ tool, label, icon: Icon, help }: ToolButtonProps) {
  const isEmpty = useEditor((state) => shownDesign(state).groups.length === 0);
  return (
    <Tooltip text={isEmpty ? 'Put tiles on the canvas first' : help} side="right">
      <Button
        look="quiet"
        className="justify-start"
        disabled={isEmpty}
        focusableWhenDisabled
        onClick={() => openTool(tool)}
      >
        <Icon className="size-icon" aria-hidden />
        {label}
      </Button>
    </Tooltip>
  );
}
