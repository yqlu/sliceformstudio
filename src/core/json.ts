import type { z } from 'zod';
import { err, ok, type Result } from './brand.ts';

/** Some editors put a byte order mark in front of a text, which isn't part of the JSON. */
export function parseJson(text: string): Result<unknown, { readonly kind: 'notJson' }> {
  try {
    return ok(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch {
    return err({ kind: 'notJson' });
  }
}

/** What a schema makes of a value, or the path of the first mistake. */
export function readAs<T>(
  schema: z.ZodType<T>,
  json: unknown,
): Result<T, { readonly kind: 'malformed'; readonly path: string }> {
  try {
    const read = schema.safeParse(json);
    if (read.success) return ok(read.data);
    return err({ kind: 'malformed', path: read.error.issues[0]?.path.join('.') ?? '' });
  } catch {
    // zod runs out of stack if a list has more than about 100,000 mistakes in it.
    return err({ kind: 'malformed', path: '' });
  }
}
