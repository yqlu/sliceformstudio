import type { ShownSolid } from '../tracing/shownPaper.ts';

/** What a program for 3D opens, and the colors that go with it, which have to be in a file of their own */
export interface ObjFiles {
  readonly obj: string;
  readonly mtl: string;
}

/**
 * One object for each piece. Y is up, as programs expect it of this format, so Blender lays the design flat. `scale` is how many
 * units a px of the design is.
 */
export function objFiles(solids: readonly ShownSolid[], scale: number, materials: string): ObjFiles {
  const all = solids.flatMap(({ solid }) => solid.corners);
  const middle = (axis: 0 | 1): number => {
    let [least, most] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const corner of all) [least, most] = [Math.min(least, corner[axis]), Math.max(most, corner[axis])];
    return all.length > 0 ? (least + most) / 2 : 0;
  };
  const [x0, y0] = [middle(0), middle(1)];
  const lines = ['# Sliceform Studio. 1 unit is 1 cm.', `mtllib ${materials}`];
  let before = 1;
  for (const { name, material, solid } of solids) {
    lines.push(`o ${word(name)}`);
    for (const [x, y, z] of solid.corners) {
      lines.push(`v ${shown((x - x0) * scale)} ${shown(z * scale)} ${shown((y0 - y) * scale)}`);
    }
    lines.push(`usemtl ${word(material.name)}`, 's off');
    for (const face of solid.faces) lines.push(`f ${face.map((corner) => corner + before).join(' ')}`);
    before += solid.corners.length;
  }
  const colors = new Map(solids.map(({ material }) => [material.name, material.color]));
  const mtl = [...colors].flatMap(([name, color]) => [
    `newmtl ${word(name)}`,
    // As light, not as in a file for pictures. That is how Blender takes them.
    `Kd ${color.map(shown).join(' ')}`,
    'Ks 0.02 0.02 0.02',
    'Ns 10',
    'd 1',
    'illum 2',
  ]);
  return { obj: `${lines.join('\n')}\n`, mtl: `${mtl.join('\n')}\n` };
}

/** A space ends a name in these files. */
const word = (name: string): string => name.trim().replace(/\s+/g, '_');
const shown = (value: number): string => String(Math.round(value * 1e5) / 1e5 || 0);
