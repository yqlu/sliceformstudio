// Makes the photos of the site from the owner's, which aren't in git.
//
//   npm run photos                   from public/images
//   npm run photos -- some/folder    from another folder with the same folders in it
//
// The result is in static/photos, which isn't in git either. src/site/photos.json says which photos there are and how large
// they are, and that is in git: without the photos, the pages keep their room.

import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { PHOTO_SETS, type PhotoSet, PREVIEW, type Square } from './list.ts';
import { cutsIn } from './sprites.ts';

interface SizeInList {
  readonly width: number;
  readonly height: number;
  readonly widths: readonly number[];
}

interface Original {
  readonly name: string;
  readonly picture: () => Sharp;
}

const images = process.argv[2] ?? 'public/images';
const OUT = 'static/photos';
const LIST = 'src/site/photos.json';

async function originalsOf({ from, only, widths }: PhotoSet): Promise<readonly Original[]> {
  if ('squares' in from) return from.squares.map((square) => cut(square, Math.max(...widths)));
  const all = 'sheet' in from ? await inSheet(from.sheet) : await inFolder(from.folder);
  return only ? all.filter(({ name }) => only.includes(basename(name))) : all;
}

async function inFolder(folder: string): Promise<readonly Original[]> {
  const files = (await readdir(join(images, folder))).filter((file) => file.endsWith('.jpg'));
  return files.map((file) => ({
    name: `${folder}/${basename(file, '.jpg')}`,
    // Cameras say in the file which side is up.
    picture: () => sharp(join(images, folder, file)).autoOrient(),
  }));
}

async function inSheet(sheet: string): Promise<readonly Original[]> {
  const file = join(images, 'sprites', `${sheet}-sprite.jpg`);
  const cuts = await cutsIn(sheet, await sharp(file).metadata());
  return cuts.map(({ name, ...part }) => ({
    name: `${sheet}/${name}`,
    picture: () => sharp(file).extract(part),
  }));
}

function cut({ name, of, part }: Square, side: number): Original {
  return {
    name,
    picture: () => {
      const file = sharp(join(images, of));
      return (part ? file.extract(part) : file).resize({ width: side, height: side, fit: 'cover' });
    },
  };
}

async function make(
  { name, picture }: Original,
  wanted: readonly number[],
): Promise<readonly [name: string, SizeInList]> {
  // Otherwise it would be a JPEG again, and lose twice.
  const { data, info } = await picture().png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  const widths = [...new Set(wanted.map((width) => Math.min(width, info.width)))];
  await mkdir(join(OUT, name, '..'), { recursive: true });
  for (const width of widths) {
    await sharp(data)
      .resize({ width })
      .webp({ quality: 80, effort: 6 })
      .toFile(join(OUT, `${name}-${width}.webp`));
  }
  return [name, { width: info.width, height: info.height, widths }];
}

if (!existsSync(images)) {
  console.error(`There is no folder ${images}. Say where the photos are: npm run photos -- some/folder`);
  process.exit(1);
}
await rm(OUT, { recursive: true, force: true });
const made: (readonly [name: string, SizeInList])[] = [];
for (const set of PHOTO_SETS) {
  for (const original of await originalsOf(set)) made.push(await make(original, set.widths));
}
const { from, width, height } = PREVIEW;
await sharp(join(images, from))
  .autoOrient()
  .resize({ width, height, fit: 'cover' })
  .jpeg({ quality: 82, mozjpeg: true })
  .toFile(join(OUT, 'preview.jpg'));

const sizeOf = ({ width, height, widths }: SizeInList) =>
  `{ "width": ${width}, "height": ${height}, "widths": [${widths.join(', ')}] }`;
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
