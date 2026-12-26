import type { FreeVariable, SegmentRef, Wish } from '../../core/optimize/constraint.ts';
import { withSegments } from '../../core/optimize/constraint.ts';
import { sameVariable } from '../../core/optimize/handles.ts';
import type { PickedLine, Relation } from '../../core/optimize/relation.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { linePickOf } from '../store/editorState.ts';
import { NO_LINES } from '../store/mode.ts';

// Changes of the list. Nothing on the canvas moves by them, so they are no undo steps.

let made = 0;

/** Puts what someone wants of the picked lines at the end of the list. Returns its id. */
export function addRelation(
  store: EditorStore,
  wish: Wish<SegmentRef>,
  lines: readonly PickedLine[],
): number {
  const { adjusting, setAdjusting, pickLines } = store.getState();
  const id = ++made;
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

/** It can take a while to put a list together, so there is a way back. */
export function clearList(store: EditorStore): void {
  const { adjusting, setAdjusting, pickLines, say, opened } = store.getState();
  setAdjusting({ relations: [], choices: [] });
  pickLines(NO_LINES);
  const bringBack = () => {
    const now = store.getState();
    // Another design has other lines, and somebody may have begun another list.
    if (now.opened !== opened) return;
    const { relations, choices } = now.adjusting;
    now.setAdjusting({
      relations: [...adjusting.relations, ...relations],
      choices: [...choices, ...adjusting.choices],
    });
  };
  say('The list is empty now. The lines stay as they are.', 'info', {
    label: 'Bring it back',
    run: bringBack,
  });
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
