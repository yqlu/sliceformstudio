// Runs in a browser, for render.ts: draws a design in 3D as the camera of its photo saw the paper.

import { Matrix4 } from 'three';
import { openDesign } from '../../src/core/file/openDesign.ts';
import { EDGE_UNIT } from '../../src/core/geometry/numeric.ts';
import { type Lamp, PaperLight, type Rgb } from '../../src/core/paper/paperLight.ts';
import { PaperModel } from '../../src/core/paper/paperModel.ts';
import { paperOf } from '../../src/core/paper/paperStrips.ts';
import { slitFor } from '../../src/core/paper/shape.ts';
import { solidOf } from '../../src/core/paper/solid.ts';
import { PaperRenderer } from '../../src/editor/canvas/paper/PaperRenderer.ts';
import { shineOf, TABLES } from '../../src/editor/canvas/paper/table.ts';
import { stripKey, stripViewOf } from '../../src/editor/tracing/stripView.ts';
import type { Homography } from './homography.ts';

export interface PaperScene {
  /** In static/slfm_files/gallery */
  readonly design: string;
  /** Where the photo has the upper edges of the paper, for a photo of this size */
  readonly matrix: Homography;
  readonly size: { readonly width: number; readonly height: number };
  /** px of the design: how high the paper is, and how far below it the table */
  readonly height: number;
  readonly below: number;
  readonly thickness: number;
  readonly lamp: Lamp;
  /** For each color of the design, how much of red, green and blue its paper gives back */
  readonly papers: Readonly<Record<string, Rgb>>;
  /** Of the marble, as a part of how bright it is in the app */
  readonly brightness: number;
  /** Radians. How large the lamp is, from its middle */
  readonly lampSpread: number;
  /** From 0 to 1. Cameras make dark things darker and bright ones brighter, and the photo has that. */
  readonly contrast: number;
  /** px */
  readonly wide: number;
  readonly passes: number;
}

/** px. A graphics card can't have any size at once. */
const PART = 1600;

/** A PNG file as a data URL */
export async function draw(scene: PaperScene): Promise<string> {
  const { matrix, size, height, below, thickness, lamp, papers, wide, passes } = scene;
  let id = 0;
  const text = await (await fetch(`/slfm_files/gallery/${scene.design}.slfm`)).text();
  const opened = openDesign(text, () => `${id++}`);
  if (!opened.ok) throw new Error(`${scene.design} doesn’t open`);
  const view = stripViewOf(opened.value);
  const strips = paperOf(view.design, view.traced);
  const painted = new Map(view.strips.map(({ key, color }) => [key, color]));
  const colors = strips.map(({ ref }): Rgb => {
    const color = papers[painted.get(stripKey(ref)) ?? ''];
    if (!color) throw new Error(`There is no paper for ${painted.get(stripKey(ref))}`);
    return color;
  });

  const table = { ...TABLES.light, brightness: scene.brightness };
  const model = new PaperModel(strips, thickness, view.design.settings.extension * EDGE_UNIT);
  const light = new PaperLight(model);
  light.glance(lamp, shineOf(table));
  light.shine({ height, lamp, colors, table: shineOf(table) });

  const renderer = new PaperRenderer(document.createElement('canvas'));
  await new Promise<void>((resolve) => renderer.setTable(table, [1, 1, 1], resolve));
  if (!renderer.hasPictures) throw new Error('The picture of the table didn’t load');
  renderer.setPictured(1);
  renderer.setMesh(model.mesh, light.free);
  renderer.setLight(light.light, light.free);
  renderer.setRegion(model.mesh.box, height * 7 + below);
  renderer.setHeight(height, lamp, below);
  renderer.setShine(1, 0, 1);
  colors.forEach((color, strip) => {
    renderer.setStrip(strip, color, 0, 0);
  });

  const [corners, indices]: [number[], number[]] = [[], []];
  const shape = { thickness, slit: slitFor(strips, thickness), height, lift: 0 };
  for (const strip of strips) {
    const solid = solidOf(strip, shape);
    const first = corners.length / 3;
    for (const corner of solid.corners) corners.push(...corner);
    for (const [a = 0, b = 0, c = 0, d = 0] of solid.faces)
      indices.push(...[a, b, c, a, c, d].map((corner) => first + corner));
  }
  const fine = renderer.fine(light.indirect.slice(), {
    casters: { corners: Float32Array.from(corners), indices: Uint32Array.from(indices) },
    ...{ box: model.mesh.box, top: height, thickness, lampSpread: scene.lampSpread, below },
  });

  const camera = cameraOf(matrix, { x: size.width / 2, y: size.height / 2 });
  // There, the upper edges are at 0, and here the lower ones.
  const toCamera = camera.view.multiply(new Matrix4().makeTranslation(0, 0, -height));
  const picture = document.createElement('canvas');
  const high = Math.round((wide * size.height) / size.width);
  [picture.width, picture.height] = [wide, high];
  const context = picture.getContext('2d');
  if (!context) throw new Error('There is no canvas');
  const px = size.width / wide;
  const curve = Uint8ClampedArray.from({ length: 256 }, (_, i) => {
    const c = i / 255;
    return Math.round(255 * (c + (c * c * (3 - 2 * c) - c) * scene.contrast));
  });
  for (let top = 0; top < high; top += PART) {
    for (let left = 0; left < wide; left += PART) {
      const [width, rows] = [Math.min(PART, wide - left), Math.min(PART, high - top)];
      const lens = lensOf(camera, { left: left * px, top: top * px, width: width * px, height: rows * px });
      const part = {
        ...{ view: toCamera, lens, width, height: rows },
        offset: [left, high - top - rows] as const,
      };
      const values = await fine.pixels(part, passes, new AbortController().signal);
      const image = context.createImageData(width, rows);
      for (let y = 0; y < rows; y++)
        image.data.set(values.subarray((rows - 1 - y) * width * 4, (rows - y) * width * 4), y * width * 4);
      for (let i = 0; i < image.data.length; i++) image.data[i] = curve[image.data[i] ?? 0] ?? 0;
      context.putImageData(image, left, top);
    }
  }
  fine.destroy();
  renderer.destroy();
  return picture.toDataURL('image/png');
}

type Three = readonly [number, number, number];
const cross = (a: Three, b: Three): Three => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const lengthOf = (a: Three): number => Math.hypot(...a);

interface PhotoCamera {
  readonly view: Matrix4;
  readonly focal: number;
  readonly middle: { readonly x: number; readonly y: number };
  readonly far: number;
}

/** The camera that sees something flat like this, if it pointed to `middle` and its px are as wide as they are high */
function cameraOf([a, b, c, d, e, f, g, h, i]: Homography, middle: PhotoCamera['middle']): PhotoCamera {
  const [ax, bx] = [a - middle.x * g, b - middle.x * h];
  const [ay, by] = [d - middle.y * g, e - middle.y * h];
  // Both directions of the design are equally long, and at a right angle.
  const [p, q] = [ax * bx + ay * by, ax * ax + ay * ay - bx * bx - by * by];
  const [r, s] = [g * h, g * g - h * h];
  const focal = Math.sqrt(-(p * p + q * q) / (p * r + q * s));
  // x to the right, y up and z to the camera, as WebGL has it. y of the design goes down, and here it goes up.
  const seen = (u: number, v: number, w: number): Three => [
    (u - middle.x * w) / focal,
    -(v - middle.y * w) / focal,
    -w,
  ];
  const [right, up, origin] = [seen(a, d, g), seen(-b, -e, -h), seen(c, f, i)];
  const size = Math.sqrt(lengthOf(right) * lengthOf(up));
  const [zx, zy, zz] = cross(right, up).map((one) => one / size) as unknown as Three;
  const view = new Matrix4().set(
    ...([right[0], up[0], zx, origin[0]] as const),
    ...([right[1], up[1], zy, origin[1]] as const),
    ...([right[2], up[2], zz, origin[2]] as const),
    ...([0, 0, 0, 1] as const),
  );
  return { view, focal, middle, far: Math.abs(origin[2]) };
}

function lensOf(
  { focal, middle, far }: PhotoCamera,
  part: { readonly left: number; readonly top: number; readonly width: number; readonly height: number },
): Matrix4 {
  const [near, end] = [far * 0.05, far * 40];
  return new Matrix4().set(
    ...([(2 * focal) / part.width, 0, 1 - (2 * (middle.x - part.left)) / part.width, 0] as const),
    ...([0, (2 * focal) / part.height, (2 * (middle.y - part.top)) / part.height - 1, 0] as const),
    ...([0, 0, -(end + near) / (end - near), (-2 * end * near) / (end - near)] as const),
    ...([0, 0, -1, 0] as const),
  );
}
