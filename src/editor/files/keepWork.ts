import { executeAll } from '../../core/commands/execute.ts';
import { compactText } from '../../core/file/compactText.ts';
import type { Design } from '../../core/model/design.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { type EditorState, hasUnsavedChanges, sameContent } from '../store/editorState.ts';
import { editorStore, newId } from '../store/editorStore.ts';
import { CANNOT_KEEP } from '../text/messages.ts';
import { claim, claimOnly } from './claims.ts';
import { keepDesign, keptDesign, newKeptId, removeOldest, timeOfChange } from './keptDesigns.ts';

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
  /** `changedAt` of the copy as this tab found or wrote it. If it is another one now, another tab has been there. */
  #keptAt: number | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #isPressed = false;

  constructor(store: EditorStore) {
    this.#store = store;
    this.#kept = store.getState();
  }

  /** Returns a function that stops it. */
  start(): () => void {
    this.#begin(this.#store.getState());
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
    // Another tab has changed something in the storage, and that can be this copy.
    on(window, 'storage', () => this.#isIntact() || this.keepNow());
    // On a phone, this can be the last thing that a page hears.
    on(document, 'visibilitychange', () => document.hidden && this.keepNow());
    on(window, 'pagehide', () => this.keepNow());
    // The browser then asks whether to leave the page.
    on(window, 'beforeunload', (event) => this.keepNow() || event.preventDefault());
    return () => {
      listening.abort();
      unsubscribe();
      this.#stopTimer();
    };
  }

  /** False if changes would be lost without this page. */
  keepNow(): boolean {
    this.#stopTimer();
    const state = this.#store.getState();
    if (isEmpty(state.design) || (!this.#isDue(state) && this.#isIntact())) return true;
    const id = this.#write(state);
    if (id !== null) {
      this.#kept = state;
      if (id !== state.keptAs || state.cannotKeep) state.setKeptAs(id);
      void claim(id);
      return true;
    }
    if (!state.cannotKeep) {
      state.setKeptAs(state.keptAs, true);
      state.say(CANNOT_KEEP, 'error');
    }
    return !hasUnsavedChanges(state);
  }

  #stopTimer(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }
  #onTimer = (): void => {
    if (this.#isPressed) this.#timer = setTimeout(this.#onTimer, DELAY);
    else this.keepNow();
  };

  /** `before` is how the last design was left. */
  #startOver(state: EditorState, before: EditorState): void {
    this.#stopTimer();
    if (this.#isDue(before)) this.#write(before);
    this.#begin(state);
  }

  #begin(state: EditorState): void {
    this.#kept = state;
    this.#keptAt = changedAtOf(state.keptAs);
    claimOnly(state.keptAs);
  }

  /** Whether the storage still has what this tab found or put there. */
  #isIntact(): boolean {
    const { keptAs } = this.#store.getState();
    return keptAs === null || (this.#keptAt !== null && changedAtOf(keptAs) === this.#keptAt);
  }

  #isDue(state: EditorState): boolean {
    const { design, draft, fileName, saved, keptAs } = state;
    if (isEmpty(design)) return false;
    if (!sameContent(this.#kept.design, design)) return true;
    if ((draft?.unsaved ?? null) !== (this.#kept.draft?.unsaved ?? null)) return true;
    return keptAs !== null && (fileName !== this.#kept.fileName || saved !== this.#kept.saved);
  }

  /** Under which id the design is stored now. null if it isn't. */
  #write(state: EditorState): string | null {
    const foundAt = changedAtOf(state.keptAs);
    // What another tab has written stays, and this gets a copy of its own.
    const isOwn = foundAt === null || foundAt === this.#keptAt;
    const id = (isOwn ? state.keptAs : null) ?? newKeptId();
    const changedAt = timeOfChange();
    const isKept = keepDesign({
      id,
      name: state.fileName,
      changedAt,
      isSaved: !hasUnsavedChanges(state),
      template: state.template,
      text: compactText(withUnsaved(state)),
    });
    if (!isKept) return null;
    this.#keptAt = changedAt;
    if (id !== state.keptAs) void removeOldest(id);
    return id;
  }
}

const isEmpty = ({ palette, groups }: Design): boolean => palette.length === 0 && groups.length === 0;

/** null if there is no such copy. */
const changedAtOf = (id: string | null): number | null =>
  id === null ? null : (keptDesign(id)?.changedAt ?? null);

/** With changes in a panel that nobody has applied yet. */
function withUnsaved({ design, draft }: EditorState): Design {
  const changed = executeAll(design, draft?.unsaved ?? [], newId);
  return changed.ok ? changed.value : design;
}

export const keeper = new Keeper(editorStore);
