import type { FreeVariable, SegmentRef, Wish } from '../../core/optimize/constraint.ts';
import { withSegments } from '../../core/optimize/constraint.ts';
import { sameVariable } from '../../core/optimize/handles.ts';
import { choiceFor, type PickedLine, type PointChoice, type Relation } from '../../core/optimize/relation.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { linePickOf } from '../store/editorState.ts';
import { NO_LINES } from '../store/mode.ts';
import { LIST_CLEARED, removedMessage } from '../text/relations.ts';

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

/** Takes one out of the list, and offers to put it back. */
export function removeRelation(store: EditorStore, id: number): void {
  const { relations } = store.getState().adjusting;
  const number = relations.findIndex((relation) => relation.id === id) + 1;
  takeOut(store, [id], removedMessage(number));
}

export function clearList(store: EditorStore): void {
  const { relations } = store.getState().adjusting;
  takeOut(
    store,
    relations.map(({ id }) => id),
    LIST_CLEARED,
  );
}

/** It isn't an undo step, because no line moves by it. But it can take a while to set up a relation, so there is a way back. */
function takeOut(store: EditorStore, ids: readonly number[], text: string): void {
  const { adjusting: before, opened, setAdjusting, pickLines, say, ...state } = store.getState();
  const { open } = linePickOf(state);
  setAdjusting({ relations: before.relations.filter(({ id }) => !ids.includes(id)) });
  if (open !== null && ids.includes(open)) pickLines({ open: null });
  const bringBack = () => {
    const now = store.getState();
    // Another design has other lines.
    if (now.opened !== opened) return;
    const { relations, choices } = now.adjusting;
    const isNew = ({ id }: Relation) => before.relations.every((other) => other.id !== id);
    // Each one in its old place, and as it is now if it has stayed there.
    const old = before.relations.flatMap(
      (relation) =>
        relations.find(({ id }) => id === relation.id) ?? (ids.includes(relation.id) ? relation : []),
    );
    const isDecided = ({ variable }: PointChoice) => choiceFor(choices, variable) !== undefined;
    now.setAdjusting({
      relations: [...old, ...relations.filter(isNew)],
      choices: [...choices, ...before.choices.filter((choice) => !isDecided(choice))],
    });
  };
  say(text, 'info', { label: 'Bring it back', run: bringBack });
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
