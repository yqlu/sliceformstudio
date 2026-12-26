import type { Page } from '@playwright/test';

/** Tells when a page has everything it has asked for, and nothing in it moves any more. */
export function watch(page: Page): () => Promise<void> {
  let open = 0;
  page.on('request', () => open++);
  page.on('requestfinished', () => open--);
  page.on('requestfailed', () => open--);
  return async () => {
    let before: Buffer = Buffer.alloc(0);
    for (let tries = 0; tries < 50; tries++) {
      await page.waitForTimeout(100);
      const now = await page.screenshot();
      if (open === 0 && now.equals(before)) return;
      before = now;
    }
    throw new Error('The page doesn’t come to rest');
  };
}
