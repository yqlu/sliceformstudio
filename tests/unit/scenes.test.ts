import { globSync } from 'node:fs';
import sharp from 'sharp';
import { expect, test } from 'vitest';
import { MODES, nameIn } from '../../src/editor/drawing/colorModes.ts';
import { PREVIEW_SIZE } from '../../src/site/previews.ts';
import { SCENES as DOCS } from '../../tools/pictures/scenes/docs.ts';
import { SCENES as PREVIEWS } from '../../tools/pictures/scenes/previews.ts';
import { SCENES as TUTORIAL } from '../../tools/pictures/scenes/tutorial.ts';

const SCENES = [DOCS, TUTORIAL].flat();

// Otherwise nobody could take it again when the app changes.
test('each picture and clip of the app has a scene that makes it, in both modes', () => {
  const made = SCENES.flatMap(({ name, clip }) =>
    MODES.flatMap((mode) =>
      (clip ? ['avif', 'webm'] : ['avif']).map((type) => `${nameIn(mode, name)}.${type}`),
    ),
  );
  const there = globSync('**/*.*', { cwd: 'src/site/pictures' }).map((file) => file.replaceAll('\\', '/'));
  expect(there.sort()).toEqual(made.sort());
});

test('each picture for links on other sites has a scene and the right size', async () => {
  const there = globSync('*', { cwd: 'static/previews' }).map((file) => `previews/${file}`);
  expect(there.sort()).toEqual(PREVIEWS.map(({ name }) => `${name}.jpg`).sort());
  for (const file of there) expect(await sharp(`static/${file}`).metadata()).toMatchObject(PREVIEW_SIZE);
});

// Otherwise a page would jump when someone changes the mode.
test.each(SCENES)('$name has the same size in both modes', async ({ name }) => {
  const [light, dark] = await Promise.all(
    MODES.map(async (mode) => {
      const { width, height } = await sharp(`src/site/pictures/${nameIn(mode, name)}.avif`).metadata();
      return { width, height };
    }),
  );
  expect(dark).toEqual(light);
});
