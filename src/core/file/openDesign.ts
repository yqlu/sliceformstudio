import { z } from 'zod';
import { err, ok, type Result } from '../brand.ts';
import { parseJson } from '../json.ts';
import type { Design } from '../model/design.ts';
import { type ImportError, importSlfm } from '../slfm/importSlfm.ts';
import { settleColors } from '../trace/settleColors.ts';
import { checkedDesign, type Flaw } from './checkedDesign.ts';
import { FILE_VERSION } from './compactText.ts';
import { designInFile } from './designInFile.ts';
import { readOlderBeta } from './olderBeta.ts';
import { asOpened, type EarlierBeta, openCurrent } from './openCurrent.ts';

export type { Flaw } from './checkedDesign.ts';

export type OpenError =
  | ImportError
  /** Saved by a newer version of the app. */
  | { readonly kind: 'newerVersion'; readonly version: string | number }
  | Flaw
  | EarlierBeta;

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
  if (version === FIRST_TEST_VERSION) return err({ kind: 'earlierBeta', flaw: null });
  if (version !== FILE_VERSION) return err({ kind: 'newerVersion', version: version ?? '' });
  const older = readOlderBeta(file.value);
  const design = older.ok ? checkedAsSaved(older.value) : older;
  return design.ok ? ok(asOpened(design.value, newId)) : err({ kind: 'earlierBeta', flaw: design.error });
}

/** For what was made of an older file. A damaged one could open otherwise, and then be refused after it was saved. */
function checkedAsSaved(design: Design): Result<Design, Flaw> {
  const saved = checkedDesign(designInFile(design));
  return saved.ok ? ok(design) : saved;
}
