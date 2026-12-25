import type { Affine } from '../geometry/space.ts';
import type { Design } from '../model/design.ts';
import { FILE_VERSION } from './compactText.ts';
import { designInFile } from './designInFile.ts';
import { layOut } from './layout.ts';
import { designSchema } from './schema.ts';

/**
 * The text of a .slfm file, which openDesign reads. The view is what part of the canvas was on the screen. Every file of
 * this version has it, but it isn't part of the design, and openDesign ignores it.
 */
export function saveDesign(design: Design, view: Affine<'canvas', 'screen'>): string {
  const inFile = designInFile(design);
  // This puts the fields in the order of the schema, so that equal designs give equal files. If there is something wrong
  // with the design, it is still better to have a file than none.
  const ordered = designSchema.safeParse(inFile);
  const content = ordered.success ? designInFile(ordered.data) : inFile;
  return `${layOut({ version: FILE_VERSION, ...content, view })}\n`;
}
