import type { Design } from '../model/design.ts';
import { withIdsByPlace } from './ids.ts';
import { layOut } from './layout.ts';
import { designSchema } from './schema.ts';

/** The version that files are saved with. docs/file-format.md says what to do before changing it. */
export const FILE_VERSION = 1;

/** The text of a .slfm file, which openDesign reads. */
export function saveDesign(design: Design): string {
  const named = withIdsByPlace(design);
  // This puts the fields in the order of the schema, so that equal designs give equal files. If there is something wrong
  // with the design, it is still better to have a file than none.
  const ordered = designSchema.safeParse(named);
  return `${layOut({ version: FILE_VERSION, ...(ordered.success ? ordered.data : named) })}\n`;
}
