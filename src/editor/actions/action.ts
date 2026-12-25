import type { EditorState } from '../store/editorState.ts';

/** Something that a button and a shortcut do. */
export interface Action {
  readonly label: string;
  /**
   * The keys that do it. The first one is shown in tooltips. A key is called what KeyboardEvent.key calls it, in lower
   * case, with "mod+", "shift+" and "alt+" in front. "mod" is Ctrl, and Command on a Mac.
   */
  readonly keys: readonly string[];
  /** The keys only count while the keyboard is on the canvas, and not on a button or a list that needs them. */
  readonly onlyOnCanvas?: boolean;
  /** Holding the keys down doesn't do it again. */
  readonly onlyOnce?: boolean;
  /** Always, if left out. */
  readonly isEnabled?: (state: EditorState) => boolean;
  readonly run: () => void;
}
