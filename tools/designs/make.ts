// Writes the designs of the site in the format of today, from the files of the legacy app in tests/corpus.
//
//   npm run designs
//
// The result is in static/slfm_files, and in git too. docs/file-format.md says when this has to run again. Files that are up
// to date stay as they are, and so do designs in that folder that aren't from the legacy app.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { convert, isUpToDate, OLD_DESIGNS, siteFile } from './converted.ts';

const outdated = OLD_DESIGNS.filter((design) => {
  const file = siteFile(design);
  return !existsSync(file) || !isUpToDate(readFileSync(file, 'utf8'), design);
});
for (const design of outdated) writeFileSync(siteFile(design), convert(design));
console.log(`${OLD_DESIGNS.length} designs, ${outdated.length} of them written again`);
