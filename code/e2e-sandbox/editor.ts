// Apart from `util.ts`, which the portable-stories test storybooks import: a value import of
// `@playwright/test` there loads a second Playwright next to theirs.
import { type Locator, expect } from '@playwright/test';

// The editor of a story's `code`, which takes the place of the code once someone clicks in it.
export async function editorOf(code: Locator, timeout = 30_000): Promise<Locator> {
  const editor = code.locator('.cm-content');
  await expect(code.locator('pre[tabindex], .cm-content')).toBeVisible({ timeout });
  if ((await editor.count()) === 0) {
    await code.locator('pre[tabindex]').click();
  }
  await expect(editor).toHaveAttribute('contenteditable', 'true', { timeout });
  return editor;
}
