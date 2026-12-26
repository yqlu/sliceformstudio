import { leaveTool } from '../actions/tools.ts';
import { ToolColumn } from '../ui/tool-column.tsx';

export const AdjustColumn = () => <ToolColumn title="Adjust lines" onDone={leaveTool.run} />;
