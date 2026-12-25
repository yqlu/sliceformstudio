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
  /** The design as it was opened or saved last. See hasUnsavedChanges. */
  readonly saved: Design;
  /** Without the ending. */
  readonly fileName: string;
  /** Names the copy in the storage of this browser that is kept up to date. null if there is none yet. */
  readonly keptAs: string | null;
  /** Counts the designs that were opened, so that the canvas knows when to show all of a new one. */
  readonly opened: number;
}

/** The dialog in front of the editor. Which component shows it is in frame/Dialogs.tsx. */
export type Dialog =
  { readonly kind: 'newDesign' } | { readonly kind: 'openDesign' } | { readonly kind: 'newTile' };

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

/** What is known about a design that comes from the storage of this browser. */
export interface OpenedCopy {
  readonly keptAs: string | null;
  /** Whether it was in this state when it was last saved as a file. */
  readonly isSaved: boolean;
}

export interface EditorActions {
  /**
   * Changes the design, and ends a preview. Several commands at once are one undo step. If one of them is refused,
   * none counts and the user is told why. What is selected stays selected if it is still there, unless `select`
   * says otherwise.
   */
  readonly run: (
    command: Command | readonly Command[],
    select?: (changed: Design) => Selection,
  ) => Result<Design, CommandError>;
  /** Shows what commands would do to the design. Shows the design itself if they are refused or null. */
  readonly tryOut: (command: Command | readonly Command[] | null) => Result<Design, CommandError>;
  /** Not an undo step. */
  readonly setView: (view: Design['view']) => void;
  readonly undo: () => void;
  readonly redo: () => void;
  /** Starts over with another design. files/openInstead.ts makes sure that no changes to this one get lost. */
  readonly open: (design: Design, fileName: string, copy?: OpenedCopy) => void;
  /** Not an undo step, and no reason to save. */
  readonly rename: (fileName: string) => void;
  readonly markSaved: () => void;
  readonly setKeptAs: (keptAs: string | null) => void;

  readonly select: (selection: Selection) => void;
  readonly showDialog: (dialog: Dialog | null) => void;
  readonly showPanel: (panel: Panel | null) => void;
  readonly setSwitch: (name: keyof Switches, isOn: boolean) => void;
  readonly say: (text: string, tone?: Notice['tone'], action?: NoticeAction) => void;
  readonly setOpening: (name: string | null) => void;
}

export type EditorState = DocumentState & SessionState & EditorActions;

/** What the canvas and the palette show. */
export const shownDesign = ({ preview, design }: Pick<EditorState, 'preview' | 'design'>): Design =>
  preview ?? design;

export const selectionOf = ({ mode }: Pick<EditorState, 'mode'>): Selection => mode.selection;

/** Whether nothing has changed from one state of a design to another. The view doesn't count: nobody would miss that. */
export function isUnchanged(before: Design, now: Design): boolean {
  // A command only replaces the parts that it changes, and undo brings the old ones back.
  return (
    before.palette === now.palette &&
    before.groups === now.groups &&
    before.crop === now.crop &&
    before.colors === now.colors &&
    before.settings === now.settings
  );
}

/** Since it was opened or saved as a file. */
export const hasUnsavedChanges = ({ design, saved }: Pick<EditorState, 'design' | 'saved'>): boolean =>
  !isUnchanged(saved, design);

/** Nobody has opened or made anything yet. */
export const isAtStart = (state: EditorState): boolean => {
  const { palette, groups } = shownDesign(state);
  return state.opened === 0 && state.opening === null && palette.length === 0 && groups.length === 0;
};
