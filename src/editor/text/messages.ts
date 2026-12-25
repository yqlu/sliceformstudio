import { assertNever } from '../../core/brand.ts';
import type { CommandError } from '../../core/commands/command.ts';
import type { OpenError } from '../../core/file/openDesign.ts';
import {
  REGULAR_SIDES,
  type RegularTileError,
  type TypedTile,
  type TypedTileError,
} from '../../core/typed/newTileDef.ts';
import { timeAgo } from './time.ts';

// Everything that can go wrong, in words that say what to do about it.

export function commandMessage(error: CommandError): string {
  switch (error.kind) {
    case 'notFound':
      return 'That part of the design is gone. Select something else and try again.';
    case 'tileDefInUse':
      return 'This tile is still on the canvas. Delete its copies there first.';
    case 'edgeLengthMismatch':
      return 'These edges have different lengths. Pick two edges of the same length.';
    case 'edgeAlreadyJoined':
      return 'One of these edges is already joined. Click it to break that join first.';
    case 'alreadyConnected':
      return 'These tiles are already in the same group. Pick an edge of another group.';
    case 'notJoined':
      return 'This edge isn’t joined to anything, so there is nothing to break.';
    case 'nothingToInfer':
      return 'No tile on the canvas has an inferred motif. Edit a tile and choose Infer as its motif first.';
    default:
      return assertNever(error.kind);
  }
}

/** What to say when a file can't be opened. `name` is the name of the file. */
export function openMessage(error: OpenError, name: string): string {
  switch (error.kind) {
    case 'notJson':
      return /\.(slfm|wlpr)$/i.test(name)
        ? `“${name}” is damaged. Part of it may have been lost when it was downloaded or copied, so get it again.`
        : `“${name}” isn’t a Sliceform Studio design. Choose a file that ends in .slfm.`;
    case 'unsupportedVersion':
      return typeof error.version === 'number'
        ? `“${name}” was saved by version ${error.version} of the app, which is too old to open.`
        : `“${name}” isn’t a Sliceform Studio design. Choose a file that ends in .slfm.`;
    case 'newerVersion':
      return `“${name}” was saved by a newer version of the app. Reload this page and open it again.`;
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
      return `“${name}” is no longer kept in this browser. Someone removed it in another tab.`;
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

/** What to say when a design from the gallery opens that someone has changed before. */
export const changedMessage = ({ name, changedAt }: { readonly name: string; readonly changedAt: number }) =>
  `You changed “${name}” ${timeAgo(changedAt)}. This is the original.`;

/** What to say after saving. `name` is the name of the file. */
export function savedMessage(outcome: 'saved' | 'broken' | 'notLoaded', name: string): string {
  switch (outcome) {
    case 'saved':
      return `Saved as “${name}”.`;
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
      return `“${name}” couldn’t be loaded. Check your connection and reload this page.`;
    default:
      return assertNever(error);
  }
}

export function regularTileMessage(error: RegularTileError): string {
  switch (error.kind) {
    case 'sidesOutOfRange':
      return `Enter a whole number from ${REGULAR_SIDES.min} to ${REGULAR_SIDES.max}.`;
    default:
      return assertNever(error.kind);
  }
}

const FIELD_NAMES = { lengths: 'side lengths', angles: 'angles' } as const satisfies Record<
  keyof TypedTile,
  string
>;

/** `typed` is what the error is about. The message quotes from it. */
export function typedTileMessage(error: TypedTileError, typed: TypedTile): string {
  switch (error.kind) {
    case 'blank':
      return 'Enter side lengths, angles or both.';
    case 'unexpected': {
      const rest = typed[error.field].slice(error.at).trimStart();
      return rest === ''
        ? `The ${FIELD_NAMES[error.field]} stop too early. Add what is missing at the end.`
        : `“${firstCharacter(rest)}” can’t be here. Separate numbers with commas, like 1, 2.5, 360/7.`;
    }
    case 'unknownName':
      return `“${nameAt(typed[error.field], error.at)}” has no meaning here. You can use phi, sqrt, cos, sin and tan.`;
    case 'divisionByZero':
      return 'This divides by zero. Change the number after the slash.';
    case 'noRoot':
      return 'A negative number has no square root. Change the number after sqrt.';
    case 'tooLarge':
      return 'This number is too large. Enter a smaller one.';
    case 'tooDeep':
      return 'There are too many brackets inside each other. Use fewer.';
    case 'tooFewSides':
      return `A tile needs at least 3 sides. Enter more ${FIELD_NAMES[error.field]}, separated by commas.`;
    case 'lengthNotPositive':
      return `Side ${error.index + 1} has no length. Enter a number above 0.`;
    case 'lengthTooLarge':
      return `Side ${error.index + 1} is too long. A length of 1 is a normal side.`;
    case 'angleOutOfRange':
      return `Angle ${error.index + 1} is impossible. Enter a number between 0 and 360 degrees.`;
    case 'differentCounts':
      return `There are ${error.lengths} side lengths and ${error.angles} angles. Enter as many of one as of the other.`;
    case 'wrongAngleSum':
      return `The angles add up to ${rounded(error.sum)}°, but with this many sides they have to add up to ${error.expected}°.`;
    case 'doesNotClose':
      return `The last side misses the start of the first one by ${rounded(error.gap)}. Change a length or an angle.`;
    default:
      return assertNever(error);
  }
}

const rounded = (value: number): string => String(Number(value.toFixed(2)));

/** Not half of one, as text[0] can be. */
const firstCharacter = (text: string): string => [...text][0] ?? '';

const nameAt = (text: string, at: number): string => /^\p{L}+/u.exec(text.slice(at))?.[0] ?? text.slice(at);
