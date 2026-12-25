import { type CDPSession, type Page, test } from '@playwright/test';

/** For what a test can only do in Chromium, such as touching with two fingers. Elsewhere, the test is skipped. */
export function devTools(page: Page): Promise<CDPSession> {
  test.skip(page.context().browser()?.browserType().name() !== 'chromium', 'Only possible in Chromium');
  return page.context().newCDPSession(page);
}
