import { leaveTool } from '../actions/tools.ts';
import { ToolColumn } from '../ui/tool-column.tsx';

export const CropColumn = () => <ToolColumn title="Crop" onDone={leaveTool.run} />;
