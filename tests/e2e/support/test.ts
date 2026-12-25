import { test as base, expect } from '@playwright/test';
import { EditorPage } from './editorPage.ts';

export { expect };

/** Tests of the editor. Each one fails if the browser reports an error, even if all else is fine. */
export const test = base.extend<{ editor: EditorPage }>({
  editor: async ({ page }, use) => {
    const editor = new EditorPage(page);
    await use(editor);
    expect(editor.complaints).toEqual([]);
  },
});
