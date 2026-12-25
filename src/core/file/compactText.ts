import type { Design } from '../model/design.ts';
import { designInFile } from './designInFile.ts';

/** The version that files are saved with. docs/file-format.md says what "beta" means and how it ends. */
export const FILE_VERSION = '1.0-beta';

/**
 * A file that openDesign reads like one from saveDesign, for copies that are made often and that nobody looks at. It takes
 * a tenth of the time and needs no code for checking designs, but it isn't laid out, it has no view, and equal designs can
 * give different texts.
 */
export const compactText = (design: Design): string =>
  JSON.stringify({ version: FILE_VERSION, ...designInFile(design) });
