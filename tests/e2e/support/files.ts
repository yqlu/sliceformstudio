import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';

/** Drops files from the disk on the page, with all events that a browser makes of that, once the page invites it. */
export async function dropFiles(page: Page, files: readonly string[]): Promise<void> {
  const client = await page.context().newCDPSession(page);
  const drag = (type: 'dragEnter' | 'dragOver' | 'drop', x: number) =>
    client.send('Input.dispatchDragEvent', {
      type,
      x,
      y: 400,
      data: { items: [], files: files.map((file) => resolve(file)), dragOperationsMask: 1 },
    });
  await drag('dragEnter', 500);
  // The browser only asks the page whether it takes them while the pointer stays over the same thing.
  await expect(async () => {
    await drag('dragOver', 520);
    await expect(page.getByText('Drop a design to open it')).toBeVisible({ timeout: 100 });
  }).toPass();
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
