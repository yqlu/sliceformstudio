import type { APIRoute, GetStaticPaths } from 'astro';
import { MODES, type Mode, nameIn } from '../../../editor/drawing/colorModes.ts';
import { DESIGNS } from '../../../site/gallery/designs.ts';
import { drawStep, STEPS } from '../../../site/gallery/drawings.ts';

// How a design came about: Fireworks, whose photo the home page shows after the steps, and Cathedral for the preview of the tutorial.

interface Props {
  id: string;
  step: (typeof STEPS)[number];
  mode: Mode;
}

export const getStaticPaths = (() =>
  ['fireworks', 'cathedral'].flatMap((id) =>
    STEPS.flatMap((step) =>
      MODES.map((mode) => ({
        params: { drawing: `${id}-${nameIn(mode, step)}` },
        props: { id, step, mode },
      })),
    ),
  )) satisfies GetStaticPaths;

export const GET: APIRoute<Props> = async ({ props: { id, step, mode } }) => {
  const design = DESIGNS.find((one) => one.id === id);
  if (!design) throw new Error(`There is no ${id} in the gallery`);
  return new Response(await drawStep(design, step, mode), {
    headers: { 'Content-Type': 'image/svg+xml' },
  });
};
