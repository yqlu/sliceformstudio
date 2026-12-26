import type { APIRoute, GetStaticPaths } from 'astro';
import { DESIGNS, type Design } from '../../../site/gallery/designs.ts';
import { type Drawing, draw } from '../../../site/gallery/drawings.ts';

// The tiles and the strips of each design in the gallery, drawn from it, so that nobody has to keep them in step.

interface Props {
  design: Design;
  drawing: Drawing;
}

export const getStaticPaths = (() =>
  DESIGNS.filter(({ diagrams }) => diagrams !== false).flatMap((design) =>
    (['tiles', 'strips'] as const).map((drawing) => ({
      params: { id: design.id, drawing },
      props: { design, drawing },
    })),
  )) satisfies GetStaticPaths;

export const GET: APIRoute<Props> = async ({ props: { design, drawing } }) =>
  new Response(await draw(design, drawing), { headers: { 'Content-Type': 'image/svg+xml' } });
