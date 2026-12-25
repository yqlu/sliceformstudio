import type { EditorState } from '../store/editorState.ts';
import type { ModeKind } from '../store/mode.ts';

/** Something that a button and a shortcut do. */
export interface Action {
  readonly label: string;
  /**
   * The keys that do it. The first one is shown in tooltips. A key is called what KeyboardEvent.key calls it, in lower
   * case, with "mod+", "shift+" and "alt+" in front. "mod" is Ctrl, and Command on a Mac.
   */
  readonly keys: readonly string[];
  /** Where it exists. If left out, everywhere. In another mode its keys are free for something else. */
  readonly modes?: readonly ModeKind[];
  /** The keys only count while the keyboard is on the canvas, and not on a button or a list that needs them. */
  readonly onlyOnCanvas?: boolean;
  /** Keys without "mod+" also count while the keyboard is in the panel beside the canvas. For those that change nothing. */
  readonly alsoInPanel?: boolean;
  /** Holding the keys down doesn't do it again. */
  readonly onlyOnce?: boolean;
  /** Keys with "mod+" also count while someone types. For those that mean nothing in a text but something to the browser. */
  readonly alsoWhileTyping?: boolean;
  /** Always, if left out. */
  readonly isEnabled?: (state: EditorState) => boolean;
  readonly run: () => void;
}

export const existsIn = (mode: ModeKind, { modes }: Pick<Action, 'modes'>): boolean =>
  modes?.includes(mode) ?? true;

/** Whether it can be done right now. */
export const isPossible = (action: Pick<Action, 'modes' | 'isEnabled'>, state: EditorState): boolean =>
  existsIn(state.mode.kind, action) && (action.isEnabled?.(state) ?? true);
