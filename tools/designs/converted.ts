import { readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { openCurrent } from '../../src/core/file/openCurrent.ts';
import { openDesign } from '../../src/core/file/openDesign.ts';
import { saveDesign } from '../../src/core/file/saveDesign.ts';
import { identity } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';

export interface OldDesign {
  /** In tests/corpus, for example "extra/altair_colored". */
  readonly old: string;
  /** In static/slfm_files, for example "gallery/altair_colored". */
  readonly name: string;
}

/** Folders of old files, and those that their designs belong in. */
const FOLDERS = { gallery: 'gallery', starter: 'starter', extra: 'gallery' } as const;

/** The designs of the site that were made in the legacy app. */
export const OLD_DESIGNS: readonly OldDesign[] = Object.entries(FOLDERS).flatMap(([from, to]) =>
  readdirSync(`tests/corpus/${from}`)
    .map((file) => basename(file, '.slfm'))
    .map((design) => ({ old: `${from}/${design}`, name: `${to}/${design}` })),
);

export const siteFile = ({ name }: Pick<OldDesign, 'name'>): string => `static/slfm_files/${name}.slfm`;

/**
 * What a file has: the design of the old one as the app writes it today, the same in another way, or another design. Then
 * someone has changed it in the app. What today's app can't open is outdated.
 */
export function compare(text: string, design: OldDesign): 'same' | 'outdated' | 'changed' {
  const opened = openCurrent(text, counter());
  if (!opened?.ok) return 'outdated';
  // Down to the ids, because "Adjust lines" goes through what it works with in their order.
  if (!isNearly(opened.value, openOld(design))) return 'changed';
  return textForSite(opened.value) === text ? 'same' : 'outdated';
}

export const convert = (design: OldDesign): string => textForSite(openOld(design));

/** The view is what somebody had on the screen. These files are for everybody, so it is the canvas as it is. */
const textForSite = (design: Design): string => saveDesign(design, identity());

function openOld({ old }: OldDesign): Design {
  const opened = openDesign(readFileSync(`tests/corpus/${old}.slfm`, 'utf8'), counter());
  if (!opened.ok) throw new Error(`${old} doesn’t open: ${opened.error.kind}`);
  return opened.value;
}

function counter(): () => string {
  let next = 0;
  return () => `${next++}`;
}

/** Exact positions come from sines, and those have other last digits in another version of Node or on another computer. */
const ROUNDING = 1e-9;

function isNearly(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < ROUNDING;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b;
  const [fields, others] = [Object.entries(a), new Map(Object.entries(b))];
  return fields.length === others.size && fields.every(([key, value]) => isNearly(value, others.get(key)));
}
