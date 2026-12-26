import { isKeyboardOnCanvas } from '../canvas/keyboardFocus.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { type Action, existsIn, isPossible } from './action.ts';
import { matches } from './keys.ts';

/** Where keys have a meaning of their own. Dialogs aren't in here, because the state knows them, and messages have the same role. */
const OWN_KEYS =
  'textarea, select, input:not([type=range], [type=checkbox], [type=radio]), [contenteditable=true], [role=menu], [role=listbox]';

/** Beside the canvas. Most keys without "mod+" are for the canvas, and would hit something that nobody looks at. */
const PANEL = 'aside';

/**
 * The only place that listens for shortcuts. Most do nothing while someone types, and none does while a dialog is open.
 * Returns a function that stops listening.
 */
export function listenToKeyboard(actions: readonly Action[], store: EditorStore): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    const state = store.getState();
    const isIn = (place: string) => event.target instanceof Element && event.target.closest(place) !== null;
    const isTyping = isIn(OWN_KEYS);
    const isElsewhere = isTyping || state.dialog !== null;
    const isInPanel = isIn(PANEL);
    if (event.defaultPrevented) return;
    const isOnCanvas = isKeyboardOnCanvas(event);
    const meant = actions.filter((action) => {
      const { keys, onlyOnCanvas, alsoWhileTyping, alsoInPanel } = action;
      if (!existsIn(state.mode.kind, action) || (isElsewhere && !alsoWhileTyping)) return false;
      const needsMod = isElsewhere || (isInPanel && !alsoInPanel);
      const counting = needsMod ? keys.filter((name) => name.startsWith('mod+')) : keys;
      return (isOnCanvas || !onlyOnCanvas) && counting.some((name) => matches(name, event));
    });
    if (meant.length === 0) return;
    // Also if there is nothing to do right now, so that the browser doesn't do something else instead.
    event.preventDefault();
    if (state.dialog) return;
    const action = meant.find((candidate) => isPossible(candidate, state));
    if (!action || (event.repeat && action.onlyOnce)) return;
    if (isTyping) leaveField(event.target);
    action.run();
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('beforeinput', keepUndoInField);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('beforeinput', keepUndoInField);
  };
}

/**
 * The undo of the browser is for the field that has the keyboard. If there is nothing to undo in it, Chromium goes to the
 * last one that someone typed in, also behind a dialog.
 */
function keepUndoInField(event: InputEvent): void {
  const isHistory = event.inputType === 'historyUndo' || event.inputType === 'historyRedo';
  if (isHistory && event.target !== document.activeElement) event.preventDefault();
}

/** For a moment. That is when a field takes over what was typed. */
function leaveField(field: EventTarget | null): void {
  if (!(field instanceof HTMLElement)) return;
  field.blur();
  field.focus();
}
