import type { Design } from '../../core/model/design.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import { isDrawn } from '../../core/model/tile.ts';
import { linesOf } from '../../core/optimize/lines.ts';
import { leaveTool } from '../actions/tools.ts';
import { linePickOf } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { copiesText } from '../text/relations.ts';
import { HELP } from '../ui/field.ts';
import { ToolColumn } from '../ui/tool-column.tsx';
import { Offers } from './Offers.tsx';
import { RelationList } from './RelationList.tsx';

/** What lines have in common, and what they should. */
export function AdjustColumn() {
  const design = useEditor((state) => state.design);
  const { picked } = useEditor(linePickOf);
  const hasRelations = useEditor((state) => state.adjusting.relations.length > 0);
  const second = picked[1]?.def.id;
  const copies = second && copiesText(design, second);
  return (
    <ToolColumn title="Adjust lines" onDone={leaveTool.run}>
      {/* Screen readers say what comes next after each line. */}
      <div aria-live="polite" className="flex flex-col gap-1 p-3">
        <p>{hasLines(design) ? NEXT_STEPS[picked.length] : NO_LINES_YET}</p>
        {copies && <p className={HELP}>{copies}</p>}
      </div>
      {picked.length > 0 && (
        // Others for other lines, so that nothing stays open or keeps the keyboard.
        <Offers key={picked.length} design={design} index={indexDesign(design)} picked={picked} />
      )}
      {hasRelations && <RelationList />}
      {hasRelations && (
        <p className={`mt-auto border-line border-t p-3 ${HELP}`}>
          These constraints will not be persisted, only the optimized results.
        </p>
      )}
    </ToolColumn>
  );
}

function hasLines({ palette, groups }: Design): boolean {
  const onCanvas = new Set(groups.flatMap(({ tiles }) => tiles.map(({ def }) => def)));
  return palette.some((def) => onCanvas.has(def.id) && isDrawn(def) && linesOf(def).length > 0);
}

/** By how many lines are picked. */
const NEXT_STEPS: Readonly<Record<number, string>> = {
  0: 'Pick two line segments on the canvas, and then what they should have in common.',
  1: 'Pick a second line segment, or a constraint for this one alone.',
  2: 'What should these two lines have in common? The second one follows the first.',
};
const NO_LINES_YET =
  'None of the tiles on the canvas has a motif, so there are no lines yet. Give them one with the pencil in the list of tiles.';
