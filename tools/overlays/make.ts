// Draws the strips of designs exactly where the paper is in their photos.
//
//   npm run overlays                              all of them, with the photos in photos/
//   npm run overlays -- undergrowth               only this one
//   npm run overlays -- undergrowth some/folder   with the photos of another folder with the same folders in it
//
// The result is in overlays/, which isn't in git, because the photos aren't either: the drawing as an SVG file, and a page with
// the photo, the drawing and a line between them that can be moved. Instead of the drawing, the page can also show the lines of
// the design on the photo. list.ts says which ones there are.

import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { defined } from '../../src/core/brand.ts';
import { sizeOf, stripPicture, wholeDesign } from '../../src/editor/strips/picture.ts';
import { stripViewOf } from '../../src/editor/tracing/stripView.ts';
import { designIn } from '../../src/site/designFile.ts';
import { DESIGNS } from '../../src/site/gallery/designs.ts';
import { continueGround } from '../photos/continueGround.ts';
import { type Piece, repeated, stripsOf } from './design.ts';
import { fitted, papersIn } from './fit.ts';
import { type Homography, homographyFrom, seen, sightingsAt } from './homography.ts';
import { OVERLAYS, type Overlay } from './list.ts';
import { type Box, pageWith } from './page.ts';
import { drawingOnPhoto, grid, linesOnPhoto, type Size } from './picture.ts';

/** px. All of the work is done at this width, and the drawing has it too. */
const WIDTH = 1600;
/** px. Of the photo in the page. */
const PAGE_WIDTH = 3200;
const OUT = 'overlays';

const [wanted, images = 'photos'] = process.argv.slice(2);

async function make(overlay: Overlay, places: NonNullable<Overlay['places']>): Promise<void> {
  const { id, photo, papers, ground, groundFrom, repeats } = overlay;
  const { title } = defined(
    DESIGNS.find((design) => design.id === id),
    'design in the gallery',
  );
  // Cameras say in the file which side is up.
  const upright = await sharp(join(images, photo)).autoOrient().png({ compressionLevel: 1 }).toBuffer();
  const { width: fullWidth = 0 } = await sharp(upright).metadata();
  const { data, info } = await sharp(upright)
    .resize({ width: WIDTH })
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true });
  const size = { width: info.width, height: info.height };

  const once = await stripsOf(overlay);
  const { lines, pieces } = repeats ? repeated(once, repeats) : once;
  const scale = WIDTH / fullWidth;
  const rough = homographyFrom(
    places.flatMap(([design, { x, y }]) => sightingsAt(design, { x: x * scale, y: y * scale })),
  );
  if (!rough) throw new Error(`The places of ${id} are on one line, or two of them are the same`);
  const { matrix, offs, found } = fitted(rough, lines, await papersIn(sharp(data), Object.values(papers)));

  const drawing = drawingOnPhoto(pieces, matrix, size, { title, ground });
  const forPage = sharp(upright).resize({ width: PAGE_WIDTH, withoutEnlargement: true });
  const withGround = groundFrom ? await continueGround(forPage, groundFrom) : forPage;
  const { data: large, info: largeInfo } = await withGround
    .avif({ quality: 60, effort: 4 })
    .toBuffer({ resolveWithObject: true });
  const page = pageWith({
    ...{ title, ground, size },
    wider: largeInfo.width / Math.min(PAGE_WIDTH, fullWidth),
    piece: pieceIn(size, pieces, matrix),
    photo: `data:image/avif;base64,${large.toString('base64')}`,
    drawing: svgAddress(drawing),
    lines: svgAddress(linesOnPhoto(lines, matrix, size, { title, color: overlay.lines })),
  });
  await writeFile(join(OUT, `${id}.svg`), drawing);
  await writeFile(join(OUT, `${id}.html`), page);
  const off = (share: number) => (offs[Math.floor(share * (offs.length - 1))] ?? 0).toFixed(1);
  console.log(
    `${id}: found ${Math.round(100 * found)}% of the edges. Half of them are less than ${off(0.5)} px away from the drawing, and 90% less than ${off(0.9)} px, in a photo ${WIDTH} px wide. Look at ${OUT}/${id}.html`,
  );
}

const svgAddress = (svg: string): string =>
  `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

/** null if it goes on beyond the photo. */
function pieceIn({ width, height }: Size, pieces: readonly Piece[], matrix: Homography): Box | null {
  const places = pieces.flatMap(({ outline }) => outline.map((place) => seen(matrix, place)));
  const [across, down] = [places.map(({ x }) => x), places.map(({ y }) => y)];
  const least = (values: readonly number[]) => values.reduce((one, other) => Math.min(one, other));
  const most = (values: readonly number[]) => values.reduce((one, other) => Math.max(one, other));
  const box = { left: least(across), top: least(down), right: most(across), bottom: most(down) };
  const isInside = box.left > 0 && box.top > 0 && box.right < width && box.bottom < height;
  return isInside ? box : null;
}

/** The photo and the design, each with its px, to read places from. */
async function makeGrids({ id, photo, design: name }: Overlay): Promise<void> {
  const upright = sharp(join(images, photo)).autoOrient();
  const { data, info } = await upright.png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const lines = Buffer.from(grid({ left: 0, top: 0, width, height }));
  await sharp(data)
    .composite([{ input: lines }])
    .jpeg({ quality: 85 })
    .toFile(join(OUT, `${id}-photo.jpg`));

  const view = stripViewOf(await designIn(`gallery/${name}`));
  const part = defined(wholeDesign(view) ?? undefined, 'strips');
  const drawing = stripPicture(view, part, { title: id, hasGround: true });
  const withGrid = drawing.replace(
    '</svg>',
    `${grid({ left: part.left, top: part.top, ...sizeOf(part) }).replace('<svg ', `<svg x="${part.left}" y="${part.top}" `)}</svg>`,
  );
  await writeFile(join(OUT, `${id}-design.svg`), withGrid);
  console.log(
    `${id} has no places yet. Find four in ${OUT}/${id}-photo.jpg and ${OUT}/${id}-design.svg, and put them into tools/overlays/list.ts`,
  );
}

const chosen = OVERLAYS.filter(({ id }) => !wanted || id === wanted);
if (chosen.length === 0) {
  console.error(`There is no overlay ${wanted}. There are: ${OVERLAYS.map(({ id }) => id).join(', ')}`);
  process.exit(1);
}
await mkdir(OUT, { recursive: true });
for (const overlay of chosen) {
  const file = join(images, overlay.photo);
  if (!existsSync(file)) {
    console.error(
      `${overlay.id}: there is no ${file}. If the photos are somewhere else: npm run overlays -- ${overlay.id} some/folder`,
    );
    process.exitCode = 1;
  } else if (overlay.places) await make(overlay, overlay.places);
  else await makeGrids(overlay);
}
