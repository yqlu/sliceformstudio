import { expect, test } from '@playwright/test';
import { ADDRESSES, askedElsewhere, linkedFrom } from './support/site.ts';

test.describe('every link of', () => {
  for (const address of ADDRESSES) {
    test(`${address} leads somewhere`, async ({ page, request, baseURL }) => {
      const elsewhere = askedElsewhere(page);
      await page.goto(address);
      // The app has its links once its script runs.
      await expect(page.locator('header a').first()).toBeVisible();
      const own = (await linkedFrom(page)).filter((link) => link.startsWith(`${baseURL}/`));
      expect(own).toContainEqual(expect.stringMatching(/\/(index\.html)?$/));

      const isThere = async (link: string): Promise<boolean> => {
        const { pathname, searchParams, hash } = new URL(link);
        const response = await request.get(link);
        if (!response.ok()) return false;
        const template = searchParams.get('template');
        if (template && !(await request.get(`/slfm_files/gallery/${template}.slfm`)).ok()) return false;
        if (!hash) return true;
        const place = `id="${decodeURIComponent(hash.slice(1))}"`;
        if (pathname === new URL(page.url()).pathname)
          return (await page.locator(`[${place}]`).count()) === 1;
        return (await response.text()).includes(place);
      };
      const lost: string[] = [];
      for (const link of own) if (!(await isThere(link))) lost.push(link);
      expect(lost).toEqual([]);
      expect(elsewhere).toEqual([]);
    });
  }
});

for (const [address, file] of [
  ['/', '/photos/preview-home.jpg'],
  ['/gallery.html', '/photos/preview-gallery.jpg'],
  ['/app.html?template=festival', '/previews/app.jpg'],
  ['/docs.html', '/previews/docs.jpg'],
  ['/tutorial.html', '/previews/tutorial.jpg'],
] as const)
  test(`the picture for links on other sites to ${address} is there`, async ({ page, request }) => {
    await page.goto(address);
    const picture = page.locator('meta[property="og:image"]');
    const isPhoto = file.startsWith('/photos/');
    // The photos aren't in git, and without them there is none.
    test.skip(isPhoto && (await picture.count()) === 0, 'Run npm run photos first');
    const { origin, pathname } = new URL((await picture.getAttribute('content')) ?? '');
    expect(origin).toBe('https://www.sliceformstudio.com');
    expect(pathname).toBe(file);
    expect((await request.get(pathname)).headers()['content-type']).toBe('image/jpeg');
  });

test('links on other sites to a page that no picture fits have none', async ({ page }) => {
  await page.goto('/changelog.html');
  await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:image"], meta[name="twitter:card"]')).toHaveCount(0);
});
