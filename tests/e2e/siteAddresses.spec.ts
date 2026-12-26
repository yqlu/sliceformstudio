import type { AddressInfo } from 'node:net';
import { type APIRequestContext, test as base, expect } from '@playwright/test';

/** The pages of the old site. Links to them are out there with and without the ending. */
const OLD = ['index', 'gallery', 'app', 'tutorial', 'docs', 'changelog'];

const test = base.extend<object, { devServer: string }>({
  /** `npm run dev`, which finds pages in another way than the build. */
  devServer: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads from the pattern what a fixture needs
    async ({}, use) => {
      const { dev } = await import('astro');
      const server = await dev({
        logLevel: 'error',
        server: { port: 4500 },
        // In a git worktree, the packages are outside of the project.
        vite: { server: { fs: { strict: false } } },
      });
      const { port }: AddressInfo = server.address;
      await use(`http://localhost:${port}`);
      await server.stop();
    },
    { scope: 'worker', timeout: 60_000 },
  ],
});

// Nothing here depends on the browser.
test.skip(({ browserName }) => browserName !== 'chromium');

const titleOf = async (request: APIRequestContext, address: string): Promise<string | undefined> =>
  /<title>(.*?)<\/title>/.exec(await (await request.get(address)).text())?.[1];

async function expectOldAddresses(request: APIRequestContext, root: string): Promise<void> {
  for (const page of OLD) {
    const [long, short] = [`${root}/${page}.html`, `${root}/${page}`];
    expect((await request.get(long)).status(), long).toBe(200);
    expect((await request.get(short)).status(), short).toBe(200);
    expect(await titleOf(request, short), short).toBe(await titleOf(request, long));
    expect(await titleOf(request, long), long).toContain('Sliceform Studio');
  }
  expect(await titleOf(request, `${root}/`)).toBe('Sliceform Studio');
}

async function expectLostPage(request: APIRequestContext, root: string): Promise<void> {
  const lost = await request.get(`${root}/no/such-page`);
  expect(lost.status()).toBe(404);
  expect(await lost.text()).toContain('Oops! Your requested page was not found.');
}

test('the build has all old addresses, and a page for those that lead nowhere', async ({
  request,
  baseURL,
}) => {
  await expectOldAddresses(request, baseURL ?? '');
  await expectLostPage(request, baseURL ?? '');
});

test('so has the dev server', async ({ request, devServer }) => {
  await expectOldAddresses(request, devServer);
  await expectLostPage(request, devServer);
});
