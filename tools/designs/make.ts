// Writes the designs of the site in the format of today, from the files of the legacy app in tests/corpus.
//
//   npm run designs
//
// The result is in static/slfm_files, and in git too. docs/file-format.md says when this has to run again. Files that are up
// to date stay as they are, and so do designs in that folder that aren't from the legacy app, or that someone has changed.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { compare, convert, OLD_DESIGNS, type OldDesign, siteFile } from './converted.ts';

function stateOf(design: OldDesign): ReturnType<typeof compare> {
  const file = siteFile(design);
  return existsSync(file) ? compare(readFileSync(file, 'utf8'), design) : 'outdated';
}

const outdated = OLD_DESIGNS.filter((design) => stateOf(design) === 'outdated');
const changed = OLD_DESIGNS.filter((design) => stateOf(design) === 'changed');
for (const design of outdated) writeFileSync(siteFile(design), convert(design));
console.log(`${OLD_DESIGNS.length} designs, ${outdated.length} of them written again`);

if (changed.length > 0) {
  console.error(`
These have been changed, and stay as they are:
${changed.map((design) => `  ${siteFile(design)}`).join('\n')}
The next version of the format would put the old designs back. So save the changed ones under another name, or take
them out of the list in tools/designs/converted.ts. If you delete such a file, the next run writes the old design again.`);
  process.exitCode = 1;
}
