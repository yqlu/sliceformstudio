import type { APIRoute, GetStaticPaths } from 'astro';
import { MODES, type Mode, nameIn } from '../../../editor/drawing/colorModes.ts';
import { pictureOf } from '../../../editor/files/picture.ts';
import { STARTER_CATEGORIES } from '../../../editor/files/starters.ts';
import { designIn } from '../../../site/designFile.ts';

// A picture next to each design to start with, drawn from it, so that nobody has to keep the two in step.

interface Props {
  starter: string;
  mode: Mode;
}

export const getStaticPaths = (() =>
  STARTER_CATEGORIES.flatMap(({ starters }) =>
    starters.flatMap(({ file }) =>
      MODES.map((mode) => ({ params: { file: nameIn(mode, file) }, props: { starter: file, mode } })),
    ),
  )) satisfies GetStaticPaths;

export const GET: APIRoute<Props> = async ({ props: { starter, mode } }) => {
  const picture = pictureOf(await designIn(`starter/${starter}`), mode);
  // This stops the build.
  if (!picture) throw new Error(`There is no picture of the design ${starter}`);
  return new Response(picture, { headers: { 'Content-Type': 'image/svg+xml' } });
};
