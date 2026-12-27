import { ok, type Result } from '../brand.ts';
import { parseJson } from '../json.ts';
import type { Design } from '../model/design.ts';
import { snapSettings } from '../model/settings.ts';
import { settleColors } from '../trace/settleColors.ts';
import { checkedDesign, type Flaw } from './checkedDesign.ts';
import { FILE_VERSION } from './compactText.ts';
import { withNewIds } from './ids.ts';

/** What the app wrote while it was being tested. Its last files are the same as those of version 1.0. */
export const BETA_VERSION = '1.0-beta';

/**
 * Opens a file as saveDesign writes it today. null for anything else: only openDesign can say what that is, but it comes
 * with all the code for old files.
 */
export function openCurrent(text: string, newId: () => string): Result<Design, Flaw> | null {
  const file = parseJson(text);
  if (!file.ok || !isCurrent(file.value)) return null;
  const design = checkedDesign(file.value);
  return design.ok ? ok(asOpened(design.value, newId)) : design;
}

/** Files from earlier in the beta have no `links`. */
const isCurrent = (json: unknown): boolean =>
  typeof json === 'object' &&
  json !== null &&
  'version' in json &&
  (json.version === FILE_VERSION || (json.version === BETA_VERSION && 'links' in json));

/** The last step. Until then, a design has the ids that its file gives by place. */
const asOpened = (design: Design, newId: () => string): Design =>
  settleColors(withNewIds({ ...design, settings: snapSettings(design.settings) }, newId));
