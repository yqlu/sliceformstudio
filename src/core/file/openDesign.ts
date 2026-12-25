import { z } from 'zod';
import { err, ok, type Result } from '../brand.ts';
import { parseJson, readAs } from '../json.ts';
import type { Design } from '../model/design.ts';
import { snapSettings } from '../model/settings.ts';
import { validateDesign } from '../model/validate.ts';
import { type ImportError, importSlfm } from '../slfm/importSlfm.ts';
import { settleColors } from '../trace/settleColors.ts';
import { FILE_VERSION } from './compactText.ts';
import { designInFile } from './designInFile.ts';
import { withNewIds } from './ids.ts';
import { isOlderBeta, readOlderBeta } from './olderBeta.ts';
import { designSchema } from './schema.ts';

export type OpenError =
  | ImportError
  /** Saved by a newer version of the app. */
  | { readonly kind: 'newerVersion'; readonly version: string | number }
  | Flaw
  /**
   * The app was still being tested when it saved this. The format has changed since then, or, if there is a flaw, that can
   * also come from damage.
   */
  | { readonly kind: 'earlierBeta'; readonly flaw: Flaw | null };

export type Flaw =
  | { readonly kind: 'malformed'; readonly path: string }
  /** The parts of the file don't fit together. For example, a strip runs through a tile that isn't there. */
  | { readonly kind: 'inconsistent'; readonly problems: readonly string[] };

const versioned = z.object({ version: z.union([z.string(), z.number()]) });
/** The legacy app wrote the numbers 0.2 and 0.3. */
const isLegacy = (version: string | number | undefined): boolean =>
  typeof version === 'string' ? !/^[1-9]\d*\.\d/.test(version) : version === undefined || version < 1;
/** What the first files of this app had. They named things by ids that say something else now, so they aren't even tried. */
const FIRST_TEST_VERSION = 1;

/**
 * Opens a file of any version. Those of the legacy app, 0.2 and 0.3, get exact positions where that is possible. All
 * ids in the design come from `newId`, which must return a different string each time.
 */
export function openDesign(text: string, newId: () => string): Result<Design, OpenError> {
  const file = parseJson(text);
  if (!file.ok) return file;
  const version = versioned.safeParse(file.value).data?.version;
  if (isLegacy(version)) {
    const imported = importSlfm(text, newId);
    if (!imported.ok) return imported;
    // Otherwise a damaged file could open, and then be refused after it was saved.
    const saved = checked(designInFile(imported.value));
    return saved.ok ? ok(settleColors(imported.value)) : saved;
  }
  if (version === FIRST_TEST_VERSION) return err({ kind: 'earlierBeta', flaw: null });
  if (version !== FILE_VERSION) return err({ kind: 'newerVersion', version: version ?? '' });
  const design = isOlderBeta(file.value) ? readOlderBeta(file.value, checked) : checked(file.value);
  if (!design.ok) return err({ kind: 'earlierBeta', flaw: design.error });
  const opened = withNewIds({ ...design.value, settings: snapSettings(design.value.settings) }, newId);
  return ok(settleColors(opened));
}

function checked(json: unknown): Result<Design, Flaw> {
  const design = readAs(designSchema, json);
  if (!design.ok) return design;
  const problems = validateDesign(design.value);
  return problems.length > 0 ? err({ kind: 'inconsistent', problems }) : design;
}
