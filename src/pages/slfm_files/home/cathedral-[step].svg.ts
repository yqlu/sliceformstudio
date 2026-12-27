import type { APIRoute, GetStaticPaths } from 'astro';
import { DESIGNS } from '../../../site/gallery/designs.ts';
import { drawStep, STEPS } from '../../../site/gallery/drawings.ts';

// How the design came about whose photo the home page shows after the steps.

interface Props {
  step: (typeof STEPS)[number];
}

export const getStaticPaths = (() =>
  STEPS.map((step) => ({ params: { step }, props: { step } }))) satisfies GetStaticPaths;

export const GET: APIRoute<Props> = async ({ props: { step } }) => {
  const cathedral = DESIGNS.find(({ id }) => id === 'cathedral');
  if (!cathedral) throw new Error('There is no Cathedral in the gallery');
  return new Response(await drawStep(cathedral, step), { headers: { 'Content-Type': 'image/svg+xml' } });
};
