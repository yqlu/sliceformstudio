import type { GroupId, HexColor, TileDefId } from '../../core/brand.ts';
import type { Command, Outcome } from '../../core/commands/command.ts';
import type { Affine } from '../../core/geometry/space.ts';
import type { Design } from '../../core/model/design.ts';
import type { StripRef } from '../../core/trace/recolor.ts';
import type { Adjusting } from './adjusting.ts';
import {
  type CropPlace,
  type EditorMode,
  type LinePick,
  type ModeKind,
  NO_LINES,
  NOTHING,
  type Selection,
} from './mode.ts';
import type { PaperPick } from './paperPick.ts';
import { sameTiles } from './sameTiles.ts';

/**
 * Changes with the same name that follow each other are one undo step. With a string they have to be quick, as when a key
 * repeats. A symbol names a single occasion, however long it takes.
 */
export type StepName = string | symbol;

/** What undo and saving are about. */
export interface DocumentState {
  readonly design: Design;
  /** Earlier designs. Undo goes back to the last one. */
  readonly past: readonly Design[];
  /** Designs that were undone. Redo goes on to the first one. */
  readonly future: readonly Design[];
  /** If `run` got a name for the last step and nothing else happened since: that, and when it was, in ms. */
  readonly lastStep: { readonly name: StepName; readonly at: number } | null;
  /** The design as it was opened or saved last. See hasUnsavedChanges. */
  readonly saved: Design;
  /** Without the ending. */
  readonly fileName: string;
  /** Names the copy in the storage of this browser that is kept up to date. null if there is none yet. */
  readonly keptAs: string | null;
  /** The browser had no room for the last changes, so that copy, if there is one, is older. */
  readonly cannotKeep: boolean;
  /** The name in the gallery of the design that this one was made from. null if it wasn't. */
  readonly template: string | null;
  /** Counts the designs that were opened, so that the canvas knows when to show all of a new one. */
  readonly opened: number;
}

/** The dialog in front of the editor. Which component shows it is in frame/Dialogs.tsx. */
export type Dialog =
  | { readonly kind: 'newDesign' }
  | { readonly kind: 'openDesign' }
  | { readonly kind: 'saveAs' }
  | { readonly kind: 'newTile' }
  | { readonly kind: 'picture' }
  /** The cutting template for all strips of a color. null for those that aren't painted. */
  | { readonly kind: 'template'; readonly color: HexColor | null };

/** What the panel on the right shows. Which component does that is in frame/SidePanel.tsx. */
export type Panel = { readonly kind: 'motif'; readonly def: TileDefId };

/** Changes in a panel that can be seen on the canvas but aren't part of the design yet. */
export interface Draft {
  /** What they do to the design. It is shown like that, also after the design itself has changed. */
  readonly commands: readonly Command[];
  /** Those of them that someone made and would lose. null if there are none. The rest is only there to look at. */
  readonly unsaved: readonly Command[] | null;
  /** Goes one step back within the draft. null if the last thing that was changed is the design. */
  readonly undo: (() => void) | null;
  readonly redo: (() => void) | null;
  /** Makes them part of the design. False after saying why that can't be. */
  readonly apply: () => boolean;
}

export interface Switches {
  /**
   * Edges that are joined next are linked where they are, and nothing moves. If off, they come to lie on each other. Says
   * nothing about the links that a design already has.
   */
  readonly linking: boolean;
  /** Tiles that are joined next may cover others. If off, edges where they would aren't offered. */
  readonly overlapping: boolean;
}

export interface Notice {
  /** Different for each notice, so that the same words can be said twice. */
  readonly id: number;
  /** An error stays until someone closes it, and so does an offer. */
  readonly tone: 'info' | 'error';
  readonly text: string;
  /** A button next to the text, for something that the editor offers to do. */
  readonly action?: NoticeAction | undefined;
  /** Why something wasn't done. It goes away with the next thing that is. */
  readonly isRefusal?: boolean;
  /** What a change did besides what somebody wanted. It isn't true any more after the next change. */
  readonly isAboutChange?: boolean;
}

export interface NoticeAction {
  /** Says what happens, such as "Join them". */
  readonly label: string;
  readonly run: () => void;
}

/** Not part of the design. */
export interface SessionState {
  /** What part of the canvas is on the screen. Not up to date in the middle of a gesture, see Viewport. */
  readonly view: Affine<'canvas', 'screen'>;
  readonly mode: EditorMode;
  readonly adjusting: Adjusting;
  /** The color that a click on a strip gives it. null takes its color off. */
  readonly brush: HexColor | null;
  /** What 3D is about. It and the brush have nothing to do with each other, and both are still there after another mode. */
  readonly paperPick: PaperPick | null;
  readonly draft: Draft | null;
  /** Shown instead of the design while there is a draft, but without its colors. null if that changes nothing. */
  readonly preview: Design | null;
  readonly dialog: Dialog | null;
  readonly panel: Panel | null;
  readonly switches: Switches;
  /** The last thing that the editor said. */
  readonly notice: Notice | null;
  /** What is being loaded. */
  readonly opening: string | null;
}

/** Where an opened design comes from, if it isn't a file. */
export interface Origin {
  readonly keptAs?: string | null;
  /** Whether it was in this state when it was last saved as a file. */
  readonly isSaved?: boolean;
  readonly template?: string | null;
  /** What the canvas shows of it at first. Tiles, if left out. */
  readonly mode?: ModeKind;
}

export interface EditorActions {
  /**
   * Changes the design. Several commands at once are one undo step. If one of them is refused, none counts and the user
   * is told why. What is selected stays selected if it is still there, unless `select` says otherwise. `brush` is the one
   * that it is changed to along with the design, and then undo takes that back as well.
   */
  readonly run: (
    command: Command | readonly Command[],
    select?: (changed: Design) => Selection,
    step?: StepName,
    brush?: HexColor,
  ) => Outcome;
  readonly setDraft: (draft: Draft | null) => void;
  /** Puts a group in front of the others. Not an undo step, and nothing that has to be saved. */
  readonly raise: (group: GroupId) => void;
  readonly setView: (view: EditorState['view']) => void;
  /**
   * If what changes can only be seen in the other mode, it goes there. A panel closes then. If that has changes that aren't
   * part of the design yet, it stays, and a message says so.
   */
  readonly undo: () => void;
  readonly redo: () => void;
  /** Starts over with another design. files/replaceDesign.ts makes sure that no changes to this one get lost. */
  readonly open: (design: Design, fileName: string, origin?: Origin) => void;
  /** Not an undo step, and no reason to save. */
  readonly rename: (fileName: string) => void;
  /** Undo can go back to here. `saved` is what the file has, if that isn't the design as it is now. */
  readonly markSaved: (saved?: Design) => void;
  readonly setKeptAs: (keptAs: string | null, cannotKeep?: boolean) => void;

  /**
   * What is selected, and a panel that is only about the mode before, go away. Changes in it that aren't part of the design
   * yet are applied before. If they can't be, it says why and stays in the mode.
   */
  readonly setMode: (kind: ModeKind) => void;
  readonly pickStrip: (strip: StripRef | null) => void;
  /** What lines are picked, or which relation is open. */
  readonly pickLines: (pick: Partial<LinePick>) => void;
  readonly setAdjusting: (adjusting: Partial<Adjusting>) => void;
  /** Where the tool for crops goes. */
  readonly aimCrop: (place: Partial<CropPlace>) => void;
  readonly setBrush: (color: HexColor | null) => void;
  readonly setPaperPick: (pick: PaperPick | null) => void;
  readonly select: (selection: Selection) => void;
  readonly showDialog: (dialog: Dialog | null) => void;
  /** One that is about tiles brings them back. */
  readonly showPanel: (panel: Panel | null) => void;
  readonly setSwitch: (name: keyof Switches, isOn: boolean) => void;
  readonly say: (text: string, tone?: Notice['tone'], action?: NoticeAction) => void;
  /** Says why something isn't done, until the next thing that is. */
  readonly refuse: (text: string) => void;
  readonly setOpening: (name: string | null) => void;
}

export type EditorState = DocumentState & SessionState & EditorActions;

/** What the canvas and the palette show. */
export const shownDesign = ({ preview, design }: Pick<EditorState, 'preview' | 'design'>): Design =>
  preview ?? design;

export const selectionOf = ({ mode }: Pick<EditorState, 'mode'>): Selection =>
  mode.kind === 'tiles' ? mode.selection : NOTHING;

export const linePickOf = ({ mode }: Pick<EditorState, 'mode'>): LinePick =>
  mode.kind === 'adjust' ? mode : NO_LINES;

export const pickedStripOf = ({ mode }: Pick<EditorState, 'mode'>): StripRef | null =>
  mode.kind === 'strips' ? mode.picked : null;

/**
 * Undo brings back what was saved, so nobody is asked about changes that they have undone. What lies on top doesn't count
 * either.
 */
export const hasUnsavedChanges = ({
  design,
  saved,
  draft,
}: Pick<EditorState, 'design' | 'saved' | 'draft'>): boolean =>
  !sameContent(design, saved) || draft?.unsaved != null;

/**
 * Whether nothing but the order of the groups is different between two states of a design. A new part of `Design` belongs in
 * here too. Otherwise its changes aren't kept, and nobody is warned.
 */
export const sameContent = (a: Design, b: Design): boolean =>
  a === b || (sameTiles(a, b) && a.colors === b.colors && a.settings === b.settings);

/** Nobody has opened or made anything yet. The first design may be on its way. */
export const hasNothing = (state: EditorState): boolean => {
  const { palette, groups } = shownDesign(state);
  return state.opened === 0 && palette.length === 0 && groups.length === 0;
};

export const isAtStart = (state: EditorState): boolean => hasNothing(state) && state.opening === null;
