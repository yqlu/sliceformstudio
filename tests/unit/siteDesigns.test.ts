import { globSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { openCurrent } from '../../src/core/file/openCurrent.ts';
import { compare, OLD_DESIGNS, siteFile } from '../../tools/designs/converted.ts';
import { idSource } from '../support/compare.ts';

const read = (file: string) => readFileSync(file, 'utf8');

test('every design of the site opens without the code for old files', () => {
  const files = globSync('static/slfm_files/*/*.slfm');
  expect(files.length).toBeGreaterThanOrEqual(OLD_DESIGNS.length);
  expect(files.filter((file) => !openCurrent(read(file), idSource())?.ok)).toEqual([]);
});

// So its strips look the same too: fileDesigns.test.ts traces each of these before and after it is saved.
test.each(OLD_DESIGNS)('$name is the same design as its old file', (design) => {
  expect(compare(read(siteFile(design)), design), 'npm run designs writes it again, or says why not').toBe(
    'same',
  );
});

test('a design that someone has changed isn’t taken for an outdated file', () => {
  const [design] = OLD_DESIGNS;
  if (!design) throw new Error('There are no old designs');
  const text = read(siteFile(design));
  const file = JSON.parse(text);
  expect(compare(JSON.stringify(file, null, 2), design)).toBe('outdated');
  expect(compare(read(`tests/corpus/${design.old}.slfm`), design)).toBe('outdated');
  const other = OLD_DESIGNS.find(({ name }) => name !== design.name);
  expect(compare(read(siteFile(other ?? design)), design)).toBe('changed');
});
