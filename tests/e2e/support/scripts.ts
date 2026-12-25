import { expect, type Page } from '@playwright/test';

/** Whether an address is that of a script of the site, by its name without the part that changes with each version. */
const isScript = (names: readonly string[], url: string): boolean =>
  names.includes(/_astro\/([\w-]+)\.[^/]+\.js$/.exec(url)?.[1] ?? '');

/**
 * Leaves out some scripts, as for a page that is older than the site or that has lost its connection. Returns a function
 * that brings them back.
 */
export async function leaveOut(page: Page, ...names: readonly string[]): Promise<() => Promise<void>> {
  const matches = (url: URL) => isScript(names, url.href);
  await page.route(matches, (route) => route.fulfill({ status: 404 }));
  return () => page.unroute(matches);
}

/** To be called before the page is opened. Waits until these scripts and all that they need have arrived. */
export function arrivalOf(page: Page, ...names: readonly string[]): () => Promise<void> {
  const missing = new Set(names);
  const onTheirWay = new Set<string>();
  page.on('request', (request) => onTheirWay.add(request.url()));
  page.on('requestfinished', (request) => {
    const url = request.url();
    onTheirWay.delete(url);
    for (const name of missing) if (isScript([name], url)) missing.delete(name);
  });
  return async () => {
    await expect.poll(() => [...missing], { timeout: 15_000 }).toEqual([]);
    await expect.poll(() => [...onTheirWay]).toEqual([]);
  };
}
