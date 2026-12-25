import { executeAll } from '../../core/commands/execute.ts';
import { compactText } from '../../core/file/compactText.ts';
import type { Design } from '../../core/model/design.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { type EditorState, hasUnsavedChanges, sameContent } from '../store/editorState.ts';
import { editorStore, newId } from '../store/editorStore.ts';
import { CANNOT_KEEP } from '../text/messages.ts';
import { claim, releaseAllBut } from './claims.ts';
import { keepDesign, newKeptId } from './keptDesigns.ts';

/** ms. All changes in this time are stored together. */
const DELAY = 1500;

/**
 * Keeps a copy of the current design in the storage of this browser. A design gets one with its first change, so what
 * someone only looks at leaves no trace.
 */
class Keeper {
  readonly #store: EditorStore;
  /** What the storage has, or the design as it was opened. */
  #kept: EditorState;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #isPressed = false;
  #hasComplained = false;

  constructor(store: EditorStore) {
    this.#store = store;
    this.#kept = store.getState();
  }

  /** Returns a function that stops it. */
  start(): () => void {
    this.#kept = this.#store.getState();
    this.#hasComplained = false;
    const unsubscribe = this.#store.subscribe((state, before) => {
      if (state.opened !== before.opened) this.#startOver(state, before);
      else if (this.#isDue(state)) this.#timer ??= setTimeout(this.#onTimer, DELAY);
    });
    const listening = new AbortController();
    const on = (target: EventTarget, type: string, listener: (event: Event) => void) =>
      target.addEventListener(type, listener, { signal: listening.signal, capture: true });
    on(window, 'pointerdown', () => (this.#isPressed = true));
    on(window, 'pointerup', () => (this.#isPressed = false));
    on(window, 'pointercancel', () => (this.#isPressed = false));
    // On a phone, this can be the last thing that a page hears.
    on(document, 'visibilitychange', () => document.hidden && this.keepNow());
    on(window, 'pagehide', () => this.keepNow());
    // The browser then asks whether to leave the page.
    on(window, 'beforeunload', (event) => this.keepNow() || event.preventDefault());
    return () => {
      listening.abort();
      unsubscribe();
      clearTimeout(this.#timer);
    };
  }

  /** False if changes would be lost without this page. */
  keepNow(): boolean {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    const state = this.#store.getState();
    if (!this.#isDue(state)) return true;
    const id = this.#write(state);
    if (id !== null) {
      this.#kept = state;
      if (id !== state.keptAs) state.setKeptAs(id);
      void claim(id);
      return true;
    }
    if (!this.#hasComplained) state.say(CANNOT_KEEP, 'error');
    this.#hasComplained = true;
    return !hasUnsavedChanges(state);
  }

  #onTimer = (): void => {
    if (this.#isPressed) this.#timer = setTimeout(this.#onTimer, DELAY);
    else this.keepNow();
  };

  /** `before` is how the last design was left. */
  #startOver(state: EditorState, before: EditorState): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#isDue(before)) this.#write(before);
    this.#kept = state;
    releaseAllBut(state.keptAs);
  }

  #isDue(state: EditorState): boolean {
    const { design, draft, fileName, saved, keptAs } = state;
    if (design.palette.length === 0 && design.groups.length === 0) return false;
    if (!sameContent(this.#kept.design, design)) return true;
    if ((draft?.unsaved ?? null) !== (this.#kept.draft?.unsaved ?? null)) return true;
    return keptAs !== null && (fileName !== this.#kept.fileName || saved !== this.#kept.saved);
  }

  /** Under which id the design is stored now. null if it isn't. */
  #write(state: EditorState): string | null {
    const id = state.keptAs ?? newKeptId();
    const isKept = keepDesign({
      id,
      name: state.fileName,
      changedAt: Date.now(),
      isSaved: !hasUnsavedChanges(state),
      text: compactText(withUnsaved(state)),
    });
    return isKept ? id : null;
  }
}

/** With changes in a panel that nobody has applied yet. */
function withUnsaved({ design, draft }: EditorState): Design {
  const changed = executeAll(design, draft?.unsaved ?? [], newId);
  return changed.ok ? changed.value : design;
}

export const keeper = new Keeper(editorStore);
