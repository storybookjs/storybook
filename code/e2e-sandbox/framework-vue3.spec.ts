import { type Locator, expect, test } from '@playwright/test';
import process from 'process';

import { toId } from 'storybook/internal/csf';

import { SbPage } from './util.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:6006';
const templateName = process.env.STORYBOOK_TEMPLATE_NAME;

test.describe('Vue 3', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(storybookUrl);
    await new SbPage(page, expect).waitUntilLoaded();
  });

  test.skip(templateName !== 'vue3-vite/default-ts', 'Only run these tests on Vue 3');

  test('updateArgs works in decorators', async ({ page }) => {
    const sbPage = new SbPage(page, expect);

    await sbPage.navigateToStory(
      'stories/renderers/vue3_vue3-vite-default-ts/decorators',
      'update-args'
    );
    const previewRoot = sbPage.previewRoot();
    const button = previewRoot.getByRole('button', { name: 'Add 1' });

    await expect(previewRoot).toContainText('0');
    await button.click();
    await expect(previewRoot).toContainText('1');
    await button.click();
    await expect(previewRoot).toContainText('2');
  });

  test('the code of a story is what is inside its template', async ({ page }) => {
    const sbPage = new SbPage(page, expect);

    await sbPage.navigateToStory('example/button', 'primary');
    await sbPage.viewAddonPanel('Controls');
    await expect(sbPage.panelContent().getByTestId('story-code')).toHaveText(
      '<Button label="Button" primary />',
      { useInnerText: true }
    );

    await sbPage.navigateToStory('example/button', 'docs');
    await expect(sbPage.previewRoot().getByTestId('story-code').first()).toHaveText(
      '<Button label="Button" primary />',
      { useInnerText: true }
    );
  });

  test('typing in the code of a story draws the story, with the state of its setup', async ({
    page,
  }) => {
    const sbPage = new SbPage(page, expect);
    const title = 'stories/renderers/vue3_vue3-vite-default-ts/owntemplate';
    const typeCode = async (editor: Locator, typed: string) => {
      await expect(editor).toHaveAttribute('contenteditable', 'true');
      await editor.click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type(typed);
    };

    await sbPage.navigateToStory(title, 'with-setup');
    await sbPage.viewAddonPanel('Controls');
    const code = sbPage.panelContent().getByTestId('story-code');
    const button = sbPage.previewRoot().getByRole('button');
    await typeCode(
      code.locator('.cm-content'),
      '<button type="button" @click="count++">Typed {{ count }}</button>'
    );
    await expect(button).toHaveText('Typed 0');
    await button.click();
    await expect(button).toHaveText('Typed 1');

    await typeCode(code.locator('.cm-content'), '<button>Typed {{ count.none.at }}</button>');
    await expect(code.getByRole('status')).toContainText('TypeError');
    await expect(button).toHaveText('Typed 0');

    await code.getByRole('button', { name: 'Reset code' }).click();
    await expect(button).toHaveText('Clicked 0 times');

    await sbPage.navigateToStory(title, 'docs');
    const story = sbPage.previewIframe().locator(`#story--${toId(title)}--with-setup`);
    const block = sbPage.previewRoot().locator('.sbdocs-preview').filter({ has: story });
    // The code of a story is an editor once it is on screen.
    await block.scrollIntoViewIfNeeded();
    await typeCode(
      block.getByTestId('story-code').locator('.cm-content'),
      '<BaseLayout><template #header>Typed in the docs</template></BaseLayout>'
    );
    await expect(story.getByTestId('header-slot')).toHaveText('Typed in the docs');
  });

  test('Decorators can consume reactive globals', async ({ page }) => {
    const sbPage = new SbPage(page, expect);

    await sbPage.navigateToStory(
      'stories/renderers/vue3_vue3-vite-default-ts/decorators',
      'reactive-global-decorator'
    );

    // Check the original language
    await expect(sbPage.previewRoot()).toContainText('Hello');

    // Select spanish in the locale toolbar and check that the text changes
    await sbPage.selectToolbar('[aria-label^="Internationalization locale"]', 'text=/Español/');
    await expect(sbPage.previewRoot()).toContainText('Hola');
  });

  // TODO: Re-enable this test once vue-component-meta is the default docgen and supports Vue 3.5 syntax.
  test.skip('docs preserve unicode prop defaults from vue-component-meta', async ({ page }) => {
    const sbPage = new SbPage(page, expect);
    const docsPages = [
      {
        title: 'stories/renderers/vue3_vue3-vite-default-ts/component-meta/unicode-with-defaults',
        expectedDefaults: [
          ['Greeting', 'こんにちは'],
          ['size', '大きい'],
          ['icon', '🚀'],
        ],
      },
      {
        title: 'stories/renderers/vue3_vue3-vite-default-ts/component-meta/unicode-define-props',
        expectedDefaults: [
          ['Greeting', '你好'],
          ['size', '大きい'],
          ['icon', '✨'],
        ],
      },
    ];

    for (const { title, expectedDefaults } of docsPages) {
      await sbPage.deepLinkToStory(storybookUrl, title, 'docs');

      const argsTable = sbPage.previewRoot().locator('.docblock-argstable');
      await expect(argsTable).toBeVisible();

      for (const [propName, defaultValue] of expectedDefaults) {
        await expect(argsTable.getByRole('row', { name: new RegExp(propName) })).toContainText(
          defaultValue
        );
      }

      await expect(argsTable).not.toContainText('\\u');
    }
  });
});
