import { expect, test } from '@playwright/test';
import process from 'process';

import { editorOf } from './editor.ts';
import { SbPage, isReactSandbox } from './util.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:8001';
const templateName = process.env.STORYBOOK_TEMPLATE_NAME || '';

test.describe('React', () => {
  test.skip(!isReactSandbox(templateName), 'Only React compiles typed JSX');
  test.skip(templateName.includes('react-native-web'), 'React Native has no story code');

  test.beforeEach(async ({ page }) => {
    await page.goto(storybookUrl);
    await new SbPage(page, expect).waitUntilLoaded();
  });

  // React's annotation `entry-preview-code` loads the compiler of typed code on the first edit, also
  // in Next.js, whose bundle of React's portable stories leaves that annotation out.
  test('typed JSX with a type in it draws the story', async ({ page }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('example/button', 'primary');
    await sbPage.viewAddonPanel('Controls');
    const code = sbPage.panelContent().getByTestId('story-code');

    await (await editorOf(code)).click();
    await page.keyboard.press('ControlOrMeta+a');
    // Put in as a whole: a key that types `>` has the editor close the tag.
    await page.keyboard.insertText('<Button label={("Typed" as string).toUpperCase()} />');

    await expect(
      sbPage.previewRoot().getByRole('button', { name: 'TYPED', exact: true })
    ).toBeVisible();
  });
});
