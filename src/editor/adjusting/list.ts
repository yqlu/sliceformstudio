import type { FreeVariable, SegmentRef, Wish } from '../../core/optimize/constraint.ts';
import { withSegments } from '../../core/optimize/constraint.ts';
import { sameVariable } from '../../core/optimize/handles.ts';
import type { PickedLine, Relation } from '../../core/optimize/relation.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { linePickOf } from '../store/editorState.ts';
import { NO_LINES } from '../store/mode.ts';

// Changes of the list. Nothing on the canvas moves by them, so they are no undo steps.

/** Puts what someone wants of the picked lines at the end of the list. Returns its id. */
export function addRelation(
  store: EditorStore,
  wish: Wish<SegmentRef>,
  lines: readonly PickedLine[],
): number {
  const { adjusting, setAdjusting, pickLines } = store.getState();
  const id = 1 + Math.max(0, ...adjusting.relations.map((relation) => relation.id));
  const own = withSegments(wish, (segment) => {
    const line = lines.find((picked) => picked.segment === segment);
    if (!line) throw new Error('A relation of lines that aren’t picked');
    return line;
  });
  setAdjusting({ relations: [...adjusting.relations, { ...own, id }] });
  pickLines(NO_LINES);
  return id;
}

export function removeRelation(store: EditorStore, id: number): void {
  const { adjusting, setAdjusting, pickLines, ...state } = store.getState();
  setAdjusting({ relations: adjusting.relations.filter((relation) => relation.id !== id) });
  if (linePickOf(state).open === id) pickLines({ open: null });
}

export function changeRelation(
  store: EditorStore,
  id: number,
  change: { readonly weight?: number; readonly target?: number },
): void {
  const { adjusting, setAdjusting } = store.getState();
  const changed = (relation: Relation): Relation => {
    if (relation.id !== id) return relation;
    const { weight = relation.weight, target } = change;
    return 'target' in relation && target !== undefined
      ? { ...relation, weight, target }
      : { ...relation, weight };
  };
  setAdjusting({ relations: adjusting.relations.map(changed) });
}

/** Lets a point move, or tells it to stay. That counts for the whole list. */
export function choosePoint(store: EditorStore, variable: FreeVariable, mayMove: boolean): void {
  const { adjusting, setAdjusting } = store.getState();
  const others = adjusting.choices.filter((choice) => !sameVariable(choice.variable, variable));
  setAdjusting({ choices: [...others, { variable, mayMove }] });
}
