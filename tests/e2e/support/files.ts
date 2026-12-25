import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { devTools } from './devTools.ts';

/** Drops files from the disk on the page, with all events that a browser makes of that, once the page invites it. */
export async function dropFiles(page: Page, files: readonly string[]): Promise<void> {
  const client = await devTools(page);
  const drag = (type: 'dragEnter' | 'dragOver' | 'drop', x: number) =>
    client.send('Input.dispatchDragEvent', {
      type,
      x,
      y: 400,
      data: { items: [], files: files.map((file) => resolve(file)), dragOperationsMask: 1 },
    });
  const invitation = page.getByText('Drop a design to open it');
  // Now and then, one of these events gets lost on its way to the page. Then all of them have to come again.
  await expect(async () => {
    await drag('dragEnter', 500);
    // The browser only asks the page whether it takes them while the pointer stays over the same thing.
    await expect(async () => {
      await drag('dragOver', 520);
      await expect(invitation).toBeVisible({ timeout: 100 });
    }).toPass({ timeout: 2000 });
    await drag('drop', 520);
    await expect(invitation).toBeHidden({ timeout: 1000 });
  }).toPass();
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
