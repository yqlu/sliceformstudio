import { isKeyboardOnCanvas } from '../canvas/keyboardFocus.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import type { Action } from './action.ts';
import { matches } from './keys.ts';

/** Where keys have a meaning of their own. */
const OWN_KEYS =
  'textarea, select, input:not([type=range], [type=checkbox], [type=radio]), [contenteditable=true], [role=menu], [role=listbox], [role=dialog]';

/**
 * The only place that listens for shortcuts. Most do nothing while someone types, and none does while a dialog is open.
 * Returns a function that stops listening.
 */
export function listenToKeyboard(actions: readonly Action[], store: EditorStore): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    const state = store.getState();
    const isTyping = event.target instanceof Element && event.target.closest(OWN_KEYS) !== null;
    if (event.defaultPrevented) return;
    const isOnCanvas = isKeyboardOnCanvas(event);
    const meant = actions.filter(({ keys, onlyOnCanvas, alsoWhileTyping }) => {
      const counting =
        isTyping || state.dialog ? keys.filter((name) => alsoWhileTyping && /^mod\+/.test(name)) : keys;
      return (isOnCanvas || !onlyOnCanvas) && counting.some((name) => matches(name, event));
    });
    if (meant.length === 0) return;
    // Also if there is nothing to do right now, so that the browser doesn't do something else instead.
    event.preventDefault();
    if (state.dialog) return;
    const action = meant.find(({ isEnabled }) => isEnabled?.(state) ?? true);
    if (!action || (event.repeat && action.onlyOnce)) return;
    if (isTyping) leaveField(event.target);
    action.run();
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}

/** For a moment. That is when a field takes over what was typed. */
function leaveField(field: EventTarget | null): void {
  if (!(field instanceof HTMLElement)) return;
  field.blur();
  field.focus();
}
