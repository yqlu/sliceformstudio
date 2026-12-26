import { err, type Result } from '../brand.ts';
import { readAs } from '../json.ts';
import type { Design } from '../model/design.ts';
import { validateDesign } from '../model/validate.ts';
import { designSchema } from './schema.ts';

export type Flaw =
  | { readonly kind: 'malformed'; readonly path: string }
  /** The parts of the file don't fit together. For example, a strip runs through a tile that isn't there. */
  | { readonly kind: 'inconsistent'; readonly problems: readonly string[] };

/** The design in the JSON of a file, with everything still named by its place. */
export function checkedDesign(json: unknown): Result<Design, Flaw> {
  const design = readAs(designSchema, json);
  if (!design.ok) return design;
  const problems = validateDesign(design.value);
  return problems.length > 0 ? err({ kind: 'inconsistent', problems }) : design;
}
