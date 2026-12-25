import type { Result, TileDefId } from '../../core/brand.ts';
import type { Command, CommandError } from '../../core/commands/command.ts';
import type { Design } from '../../core/model/design.ts';
import type { EditorMode, Selection } from './mode.ts';

/** What undo and saving are about. */
export interface DocumentState {
  readonly design: Design;
  /** Earlier designs. Undo goes back to the last one. */
  readonly past: readonly Design[];
  /** Designs that were undone. Redo goes on to the first one. */
  readonly future: readonly Design[];
  /** The name that `run` got for the last step. null if it had none, or if something else happened since. */
  readonly lastStep: string | null;
  /** The design as it was opened or saved last. See hasUnsavedChanges. */
  readonly saved: Design;
  /** Without the ending. */
  readonly fileName: string;
  /** Counts the designs that were opened, so that the canvas knows when to show all of a new one. */
  readonly opened: number;
}

/** The dialog in front of the editor. Which component shows it is in frame/Dialogs.tsx. */
export type Dialog = { readonly kind: 'newDesign' } | { readonly kind: 'newTile' };

/** What the panel on the right shows. Which component does that is in frame/SidePanel.tsx. */
export type Panel = { readonly kind: 'motif'; readonly def: TileDefId };

export interface Switches {
  /** Joined edges lie on each other. If off, edges are linked where they are and nothing moves. */
  readonly planar: boolean;
  /** Offer the motif that continues the strands of the neighbours. */
  readonly inferredMotifs: boolean;
}

export interface Notice {
  /** Different for each notice, so that the same words can be said twice. */
  readonly id: number;
  /** An error stays until someone closes it, and so does an offer. */
  readonly tone: 'info' | 'error';
  readonly text: string;
  /** A button next to the text, for something that the editor offers to do. */
  readonly action?: NoticeAction | undefined;
}

export interface NoticeAction {
  /** Says what happens, such as "Join them". */
  readonly label: string;
  readonly run: () => void;
}

/** Never saved. */
export interface SessionState {
  readonly mode: EditorMode;
  /** Shown instead of the design while a dialog or a drag tries something. */
  readonly preview: Design | null;
  readonly dialog: Dialog | null;
  readonly panel: Panel | null;
  readonly switches: Switches;
  /** The last thing that the editor said. */
  readonly notice: Notice | null;
  /** What is being loaded. */
  readonly opening: string | null;
}

export interface EditorActions {
  /**
   * Changes the design, and ends a preview. Several commands at once are one undo step. If one of them is refused,
   * none counts and the user is told why. What is selected stays selected if it is still there, unless `select`
   * says otherwise. Changes with the same `step` right after each other are one undo step, for keys that repeat.
   */
  readonly run: (
    command: Command | readonly Command[],
    select?: (changed: Design) => Selection,
    step?: string,
  ) => Result<Design, CommandError>;
  /** Shows what commands would do to the design. Shows the design itself if they are refused or null. */
  readonly tryOut: (command: Command | readonly Command[] | null) => Result<Design, CommandError>;
  /** Not an undo step. */
  readonly setView: (view: Design['view']) => void;
  readonly undo: () => void;
  readonly redo: () => void;
  /** Starts over with another design. Whether changes to this one get lost is up to the caller. */
  readonly open: (design: Design, fileName: string) => void;
  readonly markSaved: (fileName: string) => void;

  readonly select: (selection: Selection) => void;
  readonly showDialog: (dialog: Dialog | null) => void;
  readonly showPanel: (panel: Panel | null) => void;
  /** Says why if something has to stay on, because the design uses it. */
  readonly setSwitch: (name: keyof Switches, isOn: boolean) => void;
  readonly say: (text: string, tone?: Notice['tone'], action?: NoticeAction) => void;
  readonly setOpening: (name: string | null) => void;
}

export type EditorState = DocumentState & SessionState & EditorActions;

/** What the canvas and the palette show. */
export const shownDesign = ({ preview, design }: Pick<EditorState, 'preview' | 'design'>): Design =>
  preview ?? design;

export const selectionOf = ({ mode }: Pick<EditorState, 'mode'>): Selection => mode.selection;

/** The view doesn't count: nobody wants to be asked about that. */
export function hasUnsavedChanges({ design, saved }: Pick<EditorState, 'design' | 'saved'>): boolean {
  // A command only replaces the parts that it changes, and undo brings the old ones back.
  return (
    design.palette !== saved.palette ||
    design.groups !== saved.groups ||
    design.crop !== saved.crop ||
    design.colors !== saved.colors ||
    design.settings !== saved.settings
  );
}
