import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { EditorPage } from './editorPage.ts';

export { expect };

/** Tests of the editor. Each one fails if the browser reports an error, even if all else is fine. */
export const test = base.extend<{ editor: EditorPage; hasMotion: boolean }>({
  /** Off, so that everything is at its place at once. */
  hasMotion: [false, { option: true }],
  context: async ({ context, hasMotion }, use) => {
    if (!hasMotion) await context.addInitScript(asIfMotionWereReduced);
    await use(context);
  },
  page: async ({ page, browserName }, use) => {
    if (browserName === 'firefox') typeWhatIsFilledIn(page);
    await use(page);
  },
  editor: async ({ page }, use) => {
    const editor = new EditorPage(page);
    await use(editor);
    expect(editor.complaints).toEqual([]);
  },
});

/** In an installed Firefox, `fill` changes a field without telling the page. A person types. */
function typeWhatIsFilledIn(page: Page): void {
  const locators: Pick<Locator, 'fill'> = Object.getPrototypeOf(page.locator('html'));
  locators.fill = async function (this: Locator, text) {
    await this.focus();
    await this.press('Control+a');
    if (text) await this.pressSequentially(text);
    else await this.press('Delete');
  };
}

/**
 * Playwright 1.66 makes Firefox 162 crash with some ways to look things up. The editor isn't to blame: the same page stays
 * alive after the same clicks if it is read in another way.
 */
export const TOOL_CRASH = 'Playwright crashes Firefox here';

/** The setting of the system. Firefox can't be told otherwise. */
function asIfMotionWereReduced(): void {
  const real = window.matchMedia.bind(window);
  window.matchMedia = (query) => real(query.includes('prefers-reduced-motion') ? 'all' : query);
}
