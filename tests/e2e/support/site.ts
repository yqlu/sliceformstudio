import type { Page } from '@playwright/test';

/** All pages. The last two are in no list of pages: the app has a link to one, and the other is for lost addresses. */
export const ADDRESSES = [
  '/',
  '/gallery.html',
  '/app.html',
  '/tutorial.html',
  '/docs.html',
  '/changelog.html',
  '/strips.html',
  '/404.html',
] as const;

/** What a page asks other servers for. The list grows while the page is open. */
export function askedElsewhere(page: Page): readonly string[] {
  const asked: string[] = [];
  page.on('request', (request) => {
    const { protocol, hostname } = new URL(request.url());
    if (protocol.startsWith('http') && hostname !== 'localhost') asked.push(request.url());
  });
  return asked;
}

/** Full addresses of everything that the page links to or shows. */
export const linkedFrom = (page: Page): Promise<readonly string[]> =>
  page.evaluate(() => {
    const found = new Set<string>();
    const add = (address: string | null) => {
      if (address) found.add(new URL(address, location.href).href);
    };
    for (const name of ['href', 'src', 'poster', 'data-src']) {
      for (const element of document.querySelectorAll(`[${name}]`)) add(element.getAttribute(name));
    }
    for (const element of document.querySelectorAll('[srcset]')) {
      for (const part of (element.getAttribute('srcset') ?? '').split(','))
        add(part.trim().split(' ')[0] ?? '');
    }
    return [...found];
  });
