import { err, ok, type Result } from '../brand.ts';
import { parseJson } from '../json.ts';
import type { Design } from '../model/design.ts';
import { snapSettings } from '../model/settings.ts';
import { settleColors } from '../trace/settleColors.ts';
import { checkedDesign, type Flaw } from './checkedDesign.ts';
import { FILE_VERSION } from './compactText.ts';
import { withNewIds } from './ids.ts';

/**
 * The app was still being tested when it saved this. The format has changed since then, or, if there is a flaw, that can
 * also come from damage.
 */
export interface EarlierBeta {
  readonly kind: 'earlierBeta';
  readonly flaw: Flaw | null;
}

/**
 * Opens a file as saveDesign writes it today. null for anything else: only openDesign can say what that is, but it comes
 * with all the code for old files.
 */
export function openCurrent(text: string, newId: () => string): Result<Design, EarlierBeta> | null {
  const file = parseJson(text);
  if (!file.ok || !isCurrent(file.value)) return null;
  const design = checkedDesign(file.value);
  return design.ok ? ok(asOpened(design.value, newId)) : err({ kind: 'earlierBeta', flaw: design.error });
}

/** Files of the beta that olderBeta.ts reads have the same version, but one crop for the whole canvas and no links. */
const isCurrent = (json: unknown): boolean =>
  typeof json === 'object' &&
  json !== null &&
  'version' in json &&
  json.version === FILE_VERSION &&
  (!('crop' in json) || 'links' in json);

/** The last step for all files of this app. Until then, a design has the ids that its file gives by place. */
export const asOpened = (design: Design, newId: () => string): Design =>
  settleColors(withNewIds({ ...design, settings: snapSettings(design.settings) }, newId));
