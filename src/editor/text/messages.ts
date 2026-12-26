import { assertNever } from '../../core/brand.ts';
import type { CommandError, CropChange } from '../../core/commands/command.ts';
import type { OpenError } from '../../core/file/openDesign.ts';
import { timeAgo } from './time.ts';

// Everything that can go wrong, in words that say what to do about it. Tiles that someone types have a module of their
// own, because few people need it.

export function commandMessage(error: CommandError): string {
  switch (error.kind) {
    case 'notFound':
      return 'That part of the design is gone. Select something else and try again.';
    case 'tileDefInUse':
      return 'This tile is still on the canvas. Delete its copies there first.';
    case 'edgeLengthMismatch':
      return 'These edges have different lengths. Pick one that is as long.';
    case 'edgeAlreadyJoined':
      return 'This edge is already joined. Pick a free one.';
    case 'alreadyConnected':
      return 'These tiles are already in the same group. Pick an edge of another group.';
    case 'notJoined':
      return 'This edge isn’t joined to anything, so there is nothing to break.';
    case 'noCropArea':
      return 'A crop needs three corners that aren’t on one line.';
    case 'croppedAndLinked':
      return 'A group can’t be cropped and also have edges that are joined without moving tiles. Break such edges first, or remove the crop with “Crop” below the tiles.';
    default:
      return assertNever(error.kind);
  }
}

/** What to say when two groups were joined. It doesn't say which of them is the larger one, because they can be equally large. */
export function cropMessage(change: CropChange): string {
  switch (change) {
    case 'oneIsLeft':
      return 'Each of the two groups had a crop. Only one of them is left, and it counts for all tiles now. Undo brings the other one back.';
    case 'noneIsLeft':
      return 'One of the two groups had a crop, and now there is none. Undo brings it back.';
    case 'hidesTiles':
      return 'One of the two groups is cropped. That counts for all tiles now, so strips show only inside its crop.';
    default:
      return assertNever(change);
  }
}

/** Why the tool for crops has nothing to pick. */
export const LINKED_GROUP =
  'This group has edges that were joined without moving tiles, so it can’t be cropped. Break them first.';

/** What to say after a group was copied together with the others that links connect it to. */
export const copiedTogetherMessage = (others: number): string =>
  others === 1
    ? 'Copied with the group that is joined to it.'
    : `Copied with the ${others} groups that are joined to it.`;

/** Why inferred motifs can't be turned off. */
export const INFERRED_IN_USE = 'This design has tiles with an inferred motif. Give them another motif first.';

/** What to say when undo or redo changes something that tiles don't show, while someone is editing a motif. */
export const ONLY_STRIPS_CHANGED = 'That only changed how strips look. Go to Strips to see it.';

/** An offer, after a design was opened. */
export const missingJoinsMessage = (count: number): string =>
  count === 1
    ? 'Two edges lie on each other but aren’t joined, so strips end there.'
    : `${count} pairs of edges lie on each other but aren’t joined, so strips end there.`;

/** What to say when a file can't be opened. `name` is the name of the file. */
export function openMessage(error: OpenError, name: string): string {
  switch (error.kind) {
    case 'notJson':
      return /\.(slfm|wlpr)$/i.test(name)
        ? `“${name}” is damaged. Part of it may have been lost when it was downloaded or copied, so get it again.`
        : `“${name}” isn’t a Sliceform Studio design. Choose a file that ends in .slfm.`;
    case 'unsupportedVersion':
      return typeof error.version === 'number'
        ? `“${name}” was saved by version ${error.version} of the app, which is too old to open. Use a copy that was saved later if you have one.`
        : `“${name}” isn’t a Sliceform Studio design. Choose a file that ends in .slfm.`;
    case 'newerVersion':
      return `“${name}” was saved by a newer version of the app. Reload this page and open it again.`;
    case 'earlierBeta':
      return error.flaw
        ? `“${name}” was saved while this app was still being tested. Its format has changed since, or the file is damaged.`
        : `“${name}” was saved while this app was still being tested. Its format has changed since, so it can’t be opened any more.`;
    case 'missingTileDef':
      return `“${name}” is damaged: the shape of one of its tiles is missing. Open an earlier copy if you have one.`;
    case 'malformed':
    case 'inconsistent':
      return `“${name}” is damaged and can’t be opened. Open an earlier copy if you have one.`;
    default:
      return assertNever(error);
  }
}

/** What can be wrong with a file or a stored design before anyone looks at what is in it. */
export type FileError = 'tooLarge' | 'unreadable' | 'removed';

export function fileMessage(error: FileError, name: string): string {
  switch (error) {
    case 'tooLarge':
      return `“${name}” is too large to be a Sliceform Studio design. Choose a file that ends in .slfm.`;
    case 'unreadable':
      return `“${name}” can’t be read. If it is a folder, choose a file in it. Otherwise check that the file still exists.`;
    case 'removed':
      return `“${name}” is no longer kept in this browser. If you saved it as a file, open that.`;
    default:
      return assertNever(error);
  }
}

/** What to say when someone opens a stored design that another tab keeps up to date. */
export const copyMessage = (name: string): string =>
  `“${name}” is open in another tab, so you go on with a copy here.`;

/** What to say when something is dropped that isn't one file. */
export const DROP_MESSAGES = {
  several: 'Only one design can be open at a time. Drop a single file.',
  noFile: 'That isn’t a file. Drop a design that ends in .slfm.',
} as const;

export const CANNOT_KEEP =
  'This browser can’t keep your changes, because its storage is full or turned off. Save the design as a file before you leave.';

/** What to say when another design takes the place of one with changes. */
export const keptMessage = (name: string): string => `“${name}” is kept. You find it under Open.`;
/** The same if it can't be kept, before it is gone. */
export const notKeptMessage = (name: string): string =>
  `The changes to “${name}” aren’t saved. Save it as a file, or go on without them.`;

/** What to say when a design from the gallery opens that someone has changed before, and may have given another name. */
export const changedMessage = (
  original: string,
  { name, changedAt }: { readonly name: string; readonly changedAt: number },
): string =>
  `This is the original “${original}”. You changed it before (${timeAgo(changedAt)})${name === original ? '' : ` and called it “${name}”`}.`;

/** What to say after saving. `name` is the name of the file. */
export function savedMessage(
  outcome: 'saved' | 'withoutDraft' | 'broken' | 'notLoaded',
  name: string,
): string {
  switch (outcome) {
    case 'saved':
      return `Saved as “${name}”.`;
    case 'withoutDraft':
      return `Saved as “${name}”, but without the motif you are changing, because some of its strands leave the tile.`;
    case 'broken':
      return `This design couldn’t be saved properly, so leave it open. Please send the file “${name}” to info@sliceformstudio.com, and we will find out why.`;
    case 'notLoaded':
      return `“${name}” isn’t saved, because part of the editor couldn’t be loaded. Check your connection and save again.`;
    default:
      return assertNever(outcome);
  }
}

export const PART_MISSING =
  'This part of the editor couldn’t be loaded. Check your connection and try again, or reload this page.';

export type LoadError = 'notInGallery' | 'notLoaded';

/** What to say when a design from the gallery doesn't arrive. */
export function loadMessage(error: LoadError, name: string): string {
  switch (error) {
    case 'notInGallery':
      return `There is no design called “${name}” in the gallery. Check the address, or pick a design from the gallery.`;
    case 'notLoaded':
      return `“${name}” couldn’t be loaded. Check your connection and try again.`;
    default:
      return assertNever(error);
  }
}
