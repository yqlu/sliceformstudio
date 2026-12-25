import { z } from 'zod';
import { err, ok, type Result } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { snapSettings } from '../model/settings.ts';
import { validateDesign } from '../model/validate.ts';
import { type ImportError, importSlfm } from '../slfm/importSlfm.ts';
import { withNewIds } from './ids.ts';
import { FILE_VERSION } from './saveDesign.ts';
import { designSchema } from './schema.ts';

export type OpenError =
  | ImportError
  /** Saved by a newer version of the app. */
  | { readonly kind: 'newerVersion'; readonly version: number }
  /** The parts of the file don't fit together. For example, a strip runs through a tile that isn't there. */
  | { readonly kind: 'inconsistent'; readonly problems: readonly string[] };

const versioned = z.object({ version: z.number() });

/**
 * Opens a file of any version. Those of the legacy app, 0.2 and 0.3, get exact positions where that is possible. All
 * ids in the design come from `newId`, which must return a different string each time.
 */
export function openDesign(text: string, newId: () => string): Result<Design, OpenError> {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return err({ kind: 'notJson' });
  }
  const version = versioned.safeParse(file).data?.version;
  if (version === undefined || version < 1) return importSlfm(text, newId);
  if (version > FILE_VERSION) return err({ kind: 'newerVersion', version });

  const read = designSchema.safeParse(file);
  if (!read.success) {
    return err({ kind: 'malformed', path: read.error.issues[0]?.path.join('.') ?? '' });
  }
  const problems = validateDesign(read.data);
  if (problems.length > 0) return err({ kind: 'inconsistent', problems });
  return ok(withNewIds({ ...read.data, settings: snapSettings(read.data.settings) }, newId));
}
