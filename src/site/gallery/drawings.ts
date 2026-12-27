import { existsSync } from 'node:fs';
import { DesignIndex } from '../../core/model/designIndex.ts';
import type { Box } from '../../editor/drawing/box.ts';
import { type Mode, nameIn } from '../../editor/drawing/colorModes.ts';
import { boxOfTiles, canvasPicture } from '../../editor/files/canvasPicture.ts';
import { sizeOf, stripPicture, wholeDesign } from '../../editor/strips/picture.ts';
import { stripViewOf } from '../../editor/tracing/stripView.ts';
import { designIn } from '../designFile.ts';
import type { Design } from './designs.ts';

/** The file that the app opens and the drawings are made from: the one with colors, if there is one. */
export function fileOf({ id }: Design): string {
  const colored = `${id}_colored`;
  return existsSync(`static/slfm_files/gallery/${colored}.slfm`) ? colored : id;
}

/** Opens it in the app, as strips. */
export const appAddress = (design: Design): string => `/app.html?template=${fileOf(design)}&strips=true`;

/** What people see of a design next to its photo. */
export type Drawing = 'tiles' | 'strips';

export const drawingUrl = ({ id }: Design, drawing: Drawing, mode: Mode): string =>
  `/slfm_files/gallery/${id}-${nameIn(mode, drawing)}.svg`;

/** An SVG file. */
export async function draw(design: Design, drawing: Drawing, mode: Mode): Promise<string> {
  const file = fileOf(design);
  const content = await designIn(`gallery/${file}`);
  if (drawing === 'tiles') {
    const index = new DesignIndex(content);
    return canvasPicture(index, partOf(boxOfTiles(index), file), mode);
  }
  const view = stripViewOf(content);
  return stripPicture(view, partOf(view.box, file), { title: design.title, pageMode: mode });
}

/** How a design comes about. */
export const STEPS = ['tiling', 'motifs', 'strips'] as const;
type Step = (typeof STEPS)[number];

/** All steps of a design show the same part of it, so the strips are as large as the crop, and at its place. */
export async function drawStep(design: Design, step: Step, mode: Mode): Promise<string> {
  const content = await designIn(`gallery/${fileOf(design)}`);
  const part = partOf(boxOfTiles(new DesignIndex(content)), design.id);
  if (step === 'strips')
    return stripPicture(stripViewOf(content), part, { title: design.title, pageMode: mode });
  const palette = content.palette.map((def) => ({ ...def, motif: { kind: 'none' } as const }));
  return canvasPicture(new DesignIndex(step === 'motifs' ? content : { ...content, palette }), part, mode);
}

/** Everything, but only the middle of a long band, because its tiles would be tiny otherwise. */
function partOf(box: Box | null, file: string): Box {
  const whole = wholeDesign({ box });
  // This stops the build.
  if (!whole) throw new Error(`There is nothing to draw in ${file}`);
  const { width, height } = sizeOf(whole);
  const [shorter, longer] = [Math.min(width, height), Math.max(width, height)];
  if (longer < 1.5 * shorter) return whole;
  const [x, y] = [(whole.left + whole.right) / 2, (whole.top + whole.bottom) / 2];
  const half = shorter / 2;
  return { left: x - half, top: y - half, right: x + half, bottom: y + half };
}
