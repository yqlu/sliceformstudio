import type { APIRoute, GetStaticPaths } from 'astro';
import { MODES, type Mode, nameIn } from '../../../editor/drawing/colorModes.ts';
import { DESIGNS } from '../../../site/gallery/designs.ts';
import { drawStep, STEPS } from '../../../site/gallery/drawings.ts';

// How the design came about whose photo the home page shows after the steps.

interface Props {
  step: (typeof STEPS)[number];
  mode: Mode;
}

export const getStaticPaths = (() =>
  STEPS.flatMap((step) =>
    MODES.map((mode) => ({ params: { step: nameIn(mode, step) }, props: { step, mode } })),
  )) satisfies GetStaticPaths;

export const GET: APIRoute<Props> = async ({ props: { step, mode } }) => {
  const cathedral = DESIGNS.find(({ id }) => id === 'cathedral');
  if (!cathedral) throw new Error('There is no Cathedral in the gallery');
  return new Response(await drawStep(cathedral, step, mode), {
    headers: { 'Content-Type': 'image/svg+xml' },
  });
};
