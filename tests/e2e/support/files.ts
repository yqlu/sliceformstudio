import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';

/** Drops files from the disk on the page, with all events that a browser makes of that. */
export async function dropFiles(
  page: Page,
  files: readonly string[],
  { meanwhile }: { readonly meanwhile?: () => Promise<void> } = {},
): Promise<void> {
  const client = await page.context().newCDPSession(page);
  const drag = (type: 'dragEnter' | 'dragOver' | 'drop', x: number) =>
    client.send('Input.dispatchDragEvent', {
      type,
      x,
      y: 400,
      data: { items: [], files: files.map((file) => resolve(file)), dragOperationsMask: 1 },
    });
  await drag('dragEnter', 500);
  await drag('dragOver', 520);
  // The page only hears of it once the pointer stays over the same thing.
  await drag('dragOver', 520);
  await meanwhile?.();
  await drag('drop', 520);
  await client.detach();
}

/** The file that something makes the browser download. */
export async function downloadBy(
  page: Page,
  action: () => Promise<void>,
): Promise<{ readonly name: string; readonly text: string }> {
  const [download] = await Promise.all([page.waitForEvent('download'), action()]);
  return { name: download.suggestedFilename(), text: await readFile(await download.path(), 'utf8') };
}
