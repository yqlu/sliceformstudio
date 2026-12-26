import { globSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { openCurrent } from '../../src/core/file/openCurrent.ts';
import { isUpToDate, OLD_DESIGNS, siteFile } from '../../tools/designs/converted.ts';
import { idSource } from '../support/compare.ts';

const read = (file: string) => readFileSync(file, 'utf8');

test('every design of the site opens without the code for old files', () => {
  const files = globSync('static/slfm_files/*/*.slfm');
  expect(files.length).toBeGreaterThanOrEqual(OLD_DESIGNS.length);
  expect(files.filter((file) => !openCurrent(read(file), idSource())?.ok)).toEqual([]);
});

// So its strips look the same too: fileDesigns.test.ts traces each of these before and after it is saved.
test.each(OLD_DESIGNS)('$name is the same design as its old file', (design) => {
  expect(isUpToDate(read(siteFile(design)), design), 'npm run designs writes it again').toBe(true);
});
