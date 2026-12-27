// Makes the photos of the site from the owner's, which aren't in git.
//
//   npm run photos                   from photos/
//   npm run photos -- some/folder    from another folder with the same folders in it
//
// The result is in static/photos, which isn't in git either. src/site/photos.json says which photos there are and how large
// they are, and that is in git: without the photos, the pages keep their room.

import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { PREVIEW_SIZE } from '../../src/site/previews.ts';
import { continueGround } from './continueGround.ts';
import { PHOTO_SETS, type Photo, type PhotoSet, PREVIEWS } from './list.ts';

interface SizeInList {
  readonly width: number;
  readonly height: number;
  readonly widths: readonly number[];
  readonly format?: 'avif' | undefined;
}

const images = process.argv[2] ?? 'photos';
const OUT = 'static/photos';
const LIST = 'src/site/photos.json';

async function make(
  { name, file, crop, groundFrom }: Photo,
  { widths: wanted, maxHeight, isSquare, format }: PhotoSet,
): Promise<readonly [name: string, SizeInList]> {
  // Cameras say in the file which side is up.
  const original = sharp(join(images, file)).autoOrient();
  const photo = groundFrom ? await continueGround(original, groundFrom) : original;
  const part = crop ? photo.extract(crop) : photo;
  const side = Math.max(...wanted);
  const large = isSquare
    ? part.resize({ width: side, height: side, fit: 'cover' })
    : part.resize({ width: side, height: maxHeight, fit: 'inside', withoutEnlargement: true });
  // Otherwise it would be a JPEG again, and lose twice.
  const { data, info } = await large.png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  // A size that is almost the full one would only be one more file.
  const widths = [...wanted.filter((width) => width < 0.9 * info.width), info.width];
  await mkdir(join(OUT, name, '..'), { recursive: true });
  for (const width of widths) {
    const sized = sharp(data).resize({ width });
    const small = format ? sized.avif({ quality: 55, effort: 5 }) : sized.webp({ quality: 80, effort: 6 });
    await small.toFile(join(OUT, `${name}-${width}.${format ?? 'webp'}`));
  }
  return [name, { width: info.width, height: info.height, widths, format }];
}

if (!existsSync(images)) {
  console.error(`There is no folder ${images}. Say where the photos are: npm run photos -- some/folder`);
  process.exit(1);
}
await rm(OUT, { recursive: true, force: true });
const made: (readonly [name: string, SizeInList])[] = [];
for (const set of PHOTO_SETS) {
  for (const photo of set.photos) made.push(await make(photo, set));
}
for (const { name, file, crop } of PREVIEWS) {
  const photo = sharp(join(images, file)).autoOrient();
  await (crop ? photo.extract(crop) : photo)
    .resize({ ...PREVIEW_SIZE, fit: 'cover' })
    // Few of those sites know WebP.
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(join(OUT, `${name}.jpg`));
}

const sizeOf = ({ width, height, widths, format }: SizeInList) =>
  `{ "width": ${width}, "height": ${height}, "widths": [${widths.join(', ')}]${format ? `, "format": "${format}"` : ''} }`;
const list = `{\n${made.map(([name, size]) => `  "${name}": ${sizeOf(size)}`).join(',\n')}\n}\n`;
const isNew = !existsSync(LIST) || readFileSync(LIST, 'utf8') !== list;
if (isNew) await writeFile(LIST, list);
const files = await readdir(OUT, { recursive: true, withFileTypes: true });
const sizes = await Promise.all(
  files.filter((file) => file.isFile()).map((file) => stat(join(file.parentPath, file.name))),
);
const mb = sizes.reduce((sum, { size }) => sum + size, 0) / 1e6;
console.log(
  `${made.length} photos in ${sizes.length} files, ${mb.toFixed(1)} MB${isNew ? `, and a new ${LIST}` : ''}`,
);
