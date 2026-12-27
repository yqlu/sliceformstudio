import { z } from 'zod';
import { err, ok, type Result } from '../brand.ts';
import { parseJson } from '../json.ts';
import type { Design } from '../model/design.ts';
import { type ImportError, importSlfm } from '../slfm/importSlfm.ts';
import { settleColors } from '../trace/settleColors.ts';
import { checkedDesign, type Flaw } from './checkedDesign.ts';
import { designInFile } from './designInFile.ts';
import { BETA_VERSION, openCurrent } from './openCurrent.ts';

export type { Flaw } from './checkedDesign.ts';

export type OpenError =
  | ImportError
  /** Saved by a newer version of the app. */
  | { readonly kind: 'newerVersion'; readonly version: string | number }
  /** Saved while the app was being tested, before the format got its present shape. */
  | { readonly kind: 'earlierBeta' }
  | Flaw;

const versioned = z.object({ version: z.union([z.string(), z.number()]) });
/** The legacy app wrote the numbers 0.2 and 0.3. */
const isLegacy = (version: string | number | undefined): boolean =>
  typeof version === 'string' ? !/^[1-9]\d*\.\d/.test(version) : version === undefined || version < 1;
/** The first files of this app had 1. They named things by ids that say something else now, so they aren't even tried. */
const TEST_VERSIONS: readonly unknown[] = [1, BETA_VERSION];

/**
 * Opens a file of any version. Those of the legacy app, 0.2 and 0.3, get exact positions where that is possible. All
 * ids in the design come from `newId`, which must return a different string each time.
 */
export function openDesign(text: string, newId: () => string): Result<Design, OpenError> {
  const current = openCurrent(text, newId);
  if (current) return current;
  const file = parseJson(text);
  if (!file.ok) return file;
  const version = versioned.safeParse(file.value).data?.version;
  if (isLegacy(version)) {
    const imported = importSlfm(text, newId);
    if (!imported.ok) return imported;
    const whole = checkedAsSaved(imported.value);
    return whole.ok ? ok(settleColors(whole.value)) : whole;
  }
  if (TEST_VERSIONS.includes(version)) return err({ kind: 'earlierBeta' });
  return err({ kind: 'newerVersion', version: version ?? '' });
}

/** For what was made of an older file. A damaged one could open otherwise, and then be refused after it was saved. */
function checkedAsSaved(design: Design): Result<Design, Flaw> {
  const saved = checkedDesign(designInFile(design));
  return saved.ok ? ok(design) : saved;
}
