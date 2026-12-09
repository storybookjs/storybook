import { expect, test, type Page } from '@playwright/test';
import process from 'process';

import { editorOf } from './editor.ts';
import { SbPage } from './util.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:6006';
const templateName = process.env.STORYBOOK_TEMPLATE_NAME;

test.describe("typing in an html story's code", () => {
  test.skip(templateName !== 'html-vite/default-ts', 'Only run these tests on HTML');

  test.beforeEach(async ({ page }) => {
    await page.goto(storybookUrl);
    await new SbPage(page, expect).waitUntilLoaded();
  });

  const typeCode = async (page: Page, typed: string) => {
    const editor = await editorOf(
      new SbPage(page, expect).panelContent().getByTestId('story-code')
    );
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    // Put in as a whole, as a key that types `>` has the editor close the tag.
    await page.keyboard.insertText(typed.slice(0, -1));
    await page.keyboard.type(typed.slice(-1));
  };

  test('typed html and typed JavaScript draw the story, and an open quote keeps it as it was', async ({
    page,
  }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('example/page', 'logged-out');
    await sbPage.viewAddonPanel('Controls');
    const code = sbPage.panelContent().getByTestId('story-code');
    await expect(code).toContainText('createPage()');

    await typeCode(page, '<p id="typed">Typed in html</p>');
    await expect(sbPage.previewRoot().locator('#typed')).toHaveText('Typed in html');

    await typeCode(page, '<p id="typed">\n<b title="Half>Half</b></p>');
    await expect(code.getByRole('alert')).toHaveText('This does not compile: see line 2.');
    await expect(sbPage.previewRoot().locator('#typed')).toHaveText('Typed in html');

    await typeCode(
      page,
      "(() => {\n  const button = document.createElement('button');\n  button.textContent = 'Built';\n  return button;\n})()"
    );
    await expect(sbPage.previewRoot().getByRole('button', { name: 'Built' })).toBeVisible();
  });

  test('the args a render reads as a whole follow the controls, and typed code draws what it builds', async ({
    page,
  }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('example/button', 'primary');
    await sbPage.viewAddonPanel('Controls');
    const code = sbPage.panelContent().getByTestId('story-code');
    await expect(code).toContainText(
      "createButton({ onClick: fn(), primary: true, label: 'Button' })"
    );

    await sbPage.panelContent().locator('textarea[name=label]').fill('Followed');
    await expect(code).toContainText("label: 'Followed'");

    await typeCode(page, "createButton({ onClick: fn(), label: 'Typed' })");
    const button = sbPage.previewRoot().getByRole('button', { name: 'Typed' });
    await expect(button).toBeVisible();
  });
});
