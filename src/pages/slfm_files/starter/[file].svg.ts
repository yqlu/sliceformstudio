import { readFile } from 'node:fs/promises';
import type { APIRoute, GetStaticPaths } from 'astro';
import { openDesign } from '../../../core/file/openDesign.ts';
import { pictureOf } from '../../../editor/files/picture.ts';
import { STARTER_CATEGORIES, starterUrl } from '../../../editor/files/starters.ts';

// A picture next to each design to start with, drawn from it, so that nobody has to keep the two in step.

export const getStaticPaths: GetStaticPaths = () =>
  STARTER_CATEGORIES.flatMap(({ starters }) => starters.map(({ file }) => ({ params: { file } })));

export const GET: APIRoute<Record<string, never>, { file: string }> = async ({ params }) => {
  let next = 0;
  const design = openDesign(
    await readFile(`static/${starterUrl(params, 'slfm')}`, 'utf8'),
    () => `${next++}`,
  );
  const picture = design.ok ? pictureOf(design.value) : null;
  // This stops the build.
  if (!picture) throw new Error(`There is no picture of the design ${params.file}`);
  return new Response(picture, { headers: { 'Content-Type': 'image/svg+xml' } });
};
