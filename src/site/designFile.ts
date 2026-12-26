import { readFile } from 'node:fs/promises';
import { openDesign } from '../core/file/openDesign.ts';
import type { Design } from '../core/model/design.ts';

/** A design of the site, for example "gallery/medallion". One that doesn't open stops the build. */
export async function designIn(path: string): Promise<Design> {
  let next = 0;
  const design = openDesign(await readFile(`static/slfm_files/${path}.slfm`, 'utf8'), () => `${next++}`);
  if (!design.ok) throw new Error(`The design ${path} doesn’t open`);
  return design.value;
}
