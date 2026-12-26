import { globSync } from 'node:fs';
import { expect, test } from 'vitest';
import { SCENES as DOCS } from '../../tools/pictures/scenes/docs.ts';
import { SCENES as GALLERY } from '../../tools/pictures/scenes/gallery.ts';
import { SCENES as HOME } from '../../tools/pictures/scenes/home.ts';
import { SCENES as TUTORIAL } from '../../tools/pictures/scenes/tutorial.ts';

// Otherwise nobody could take it again when the app changes.
test('each picture and clip of the app has a scene that makes it', () => {
  const made = [DOCS, GALLERY, HOME, TUTORIAL]
    .flat()
    .flatMap(({ name, clip }) => (clip ? [`${name}.avif`, `${name}.webm`] : [`${name}.avif`]));
  const there = globSync('**/*.*', { cwd: 'src/site/pictures' }).map((file) => file.replaceAll('\\', '/'));
  expect(there.sort()).toEqual(made.sort());
});
