import type { APIRoute, GetStaticPaths } from 'astro';
import { pictureOf } from '../../../editor/files/picture.ts';
import { STARTER_CATEGORIES } from '../../../editor/files/starters.ts';
import { designIn } from '../../../site/designFile.ts';

// A picture next to each design to start with, drawn from it, so that nobody has to keep the two in step.

export const getStaticPaths: GetStaticPaths = () =>
  STARTER_CATEGORIES.flatMap(({ starters }) => starters.map(({ file }) => ({ params: { file } })));

export const GET: APIRoute<Record<string, never>, { file: string }> = async ({ params }) => {
  const picture = pictureOf(await designIn(`starter/${params.file}`));
  // This stops the build.
  if (!picture) throw new Error(`There is no picture of the design ${params.file}`);
  return new Response(picture, { headers: { 'Content-Type': 'image/svg+xml' } });
};
