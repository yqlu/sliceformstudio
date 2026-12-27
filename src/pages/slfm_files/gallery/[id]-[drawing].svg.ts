import type { APIRoute, GetStaticPaths } from 'astro';
import { MODES, type Mode, nameIn } from '../../../editor/drawing/colorModes.ts';
import { DESIGNS, type Design } from '../../../site/gallery/designs.ts';
import { type Drawing, draw } from '../../../site/gallery/drawings.ts';

// The tiles and the strips of each design in the gallery, drawn from it, so that nobody has to keep them in step.

interface Props {
  design: Design;
  drawing: Drawing;
  mode: Mode;
}

export const getStaticPaths = (() =>
  DESIGNS.filter(({ diagrams }) => diagrams !== false).flatMap((design) =>
    (['tiles', 'strips'] as const).flatMap((drawing) =>
      MODES.map((mode) => ({
        params: { id: design.id, drawing: nameIn(mode, drawing) },
        props: { design, drawing, mode },
      })),
    ),
  )) satisfies GetStaticPaths;

export const GET: APIRoute<Props> = async ({ props: { design, drawing, mode } }) =>
  new Response(await draw(design, drawing, mode), { headers: { 'Content-Type': 'image/svg+xml' } });
