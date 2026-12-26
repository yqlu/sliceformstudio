import { indexDesign } from '../../core/model/designIndex.ts';
import { isDrawn } from '../../core/model/tile.ts';
import { linesOf } from '../../core/optimize/lines.ts';
import { leaveTool } from '../actions/tools.ts';
import { linePickOf } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { HELP } from '../ui/field.ts';
import { ToolColumn } from '../ui/tool-column.tsx';
import { Offers } from './Offers.tsx';
import { RelationList } from './RelationList.tsx';

/** What lines have in common, and what they should. */
export function AdjustColumn() {
  const design = useEditor((state) => state.design);
  const { picked } = useEditor(linePickOf);
  const { relations } = useEditor((state) => state.adjusting);
  const onCanvas = new Set(design.groups.flatMap(({ tiles }) => tiles.map(({ def }) => def)));
  const hasLines = design.palette.some(
    (def) => onCanvas.has(def.id) && isDrawn(def) && linesOf(def).length > 0,
  );
  return (
    <ToolColumn title="Adjust lines" onDone={leaveTool.run}>
      <div className="p-3">
        <p>{hasLines ? NEXT_STEPS[picked.length] : NO_MOTIFS}</p>
      </div>
      {picked.length > 0 && <Offers design={design} index={indexDesign(design)} picked={picked} />}
      {relations.length > 0 && <RelationList />}
      <p className={`mt-auto border-line border-t p-3 ${HELP}`}>
        Only the lines are saved with the design, not this list.
      </p>
    </ToolColumn>
  );
}

/** By how many lines are picked. */
const NEXT_STEPS: Readonly<Record<number, string>> = {
  0: 'Pick two lines on the canvas, and then what they should have in common.',
  1: 'Pick the line that should follow this one, or choose something for this one alone.',
  2: 'What should these two lines have in common? The second one follows the first.',
};
const NO_MOTIFS =
  'None of the tiles on the canvas has a motif, so there are no lines yet. Give them one with the pencil in the list of tiles.';
