import { type Locator, expect, test } from '@playwright/test';
import process from 'process';

import { editorOf } from './editor.ts';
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
      '<Button label="Button" primary @click="onClick" />',
      { useInnerText: true }
    );

    await sbPage.navigateToStory('example/button', 'docs');
    await expect(sbPage.previewRoot().getByTestId('story-code').first()).toHaveText(
      '<Button label="Button" primary @click="onClick" />',
      { useInnerText: true }
    );
  });

  const title = 'stories/renderers/vue3_vue3-vite-default-ts/owntemplate';

  test('typing in the code of a story draws the story, with the state of its setup', async ({
    page,
  }) => {
    const sbPage = new SbPage(page, expect);
    const typeCode = async (code: Locator, typed: string) => {
      const editor = await editorOf(code);
      await editor.click();
      await page.keyboard.press('ControlOrMeta+a');
      // Put in as a whole: a key that types `>` has the editor close the tag.
      await page.keyboard.insertText(typed);
    };

    await sbPage.navigateToStory(title, 'with-setup');
    await sbPage.viewAddonPanel('Controls');
    const code = sbPage.panelContent().getByTestId('story-code');
    const button = sbPage.previewRoot().getByRole('button');
    await typeCode(code, '<button type="button" @click="count++">Typed {{ count }}</button>');
    await expect(button).toHaveText('Typed 0');
    await button.click();
    await expect(button).toHaveText('Typed 1');

    await typeCode(code, '<button type="button" @click="count++">Count {{ count }}</button>');
    await expect(button).toHaveText('Count 1');

    await typeCode(code, '<button>Typed {{ count.none.at }}</button>');
    await expect(code.getByRole('alert')).toContainText('This does not render');
    await expect(button).toHaveText('Count 1');

    await sbPage.panelContent().getByRole('button', { name: 'Reset code and controls' }).click();
    await expect(button).toHaveText('Clicked 0 times');

    await sbPage.navigateToStory(title, 'docs');
    const docs = sbPage.previewRoot();
    await typeCode(
      docs.getByTestId('story-code').first(),
      '<BaseLayout><template #header>Typed in the docs</template></BaseLayout>'
    );
    await expect(docs.getByTestId('header-slot').first()).toHaveText('Typed in the docs');
  });

  test('an edit that does not compile, or names no component, keeps the drawing and says why', async ({
    page,
  }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory(title, 'with-setup');
    await sbPage.viewAddonPanel('Controls');
    const code = sbPage.panelContent().getByTestId('story-code');
    const button = sbPage.previewRoot().getByRole('button');
    const typed = '<button type="button" @click="count++">Typed {{ count }}</button>';
    const typeCode = async (text: string) => {
      const editor = await editorOf(code);
      await editor.click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.insertText(text);
    };

    await typeCode(typed);
    // The first edit draws the story afresh.
    await expect(button).toHaveText('Typed 0');
    await button.click();
    await expect(button).toHaveText('Typed 1');

    // As they are typed: a quote left open, a `<` that starts no tag yet, a tag with a dot. A
    // production build of Vue's compiler draws the first two as nothing and as text by itself.
    // Each after code that draws, so that each says its own.
    for (const [edit, said] of [
      [`${typed}\n<span title=" />`, 'This does not compile: see line 2.'],
      [`<div>\n  ${typed}\n  <\n</div>`, 'This does not compile: see line 3.'],
      [`${typed}\n<Modal.Root />`, '`<Modal.Root>` on line 2 is no component this story knows.'],
      // A tag left open after the last one, of which the build draws the `/` as text.
      [`${typed}\n<Foo.Bar /`, 'This does not compile: see line 2.'],
      [`${typed}\nafter <Foo.Bar /`, 'This does not compile: see line 2.'],
      // An attribute typed against the one before it.
      [typed.replace('" @click', '"@click'), 'This does not compile.'],
    ]) {
      await typeCode(edit);
      await expect(code.getByRole('alert')).toContainText(said);
      await expect(button).toHaveText('Typed 1');
      await typeCode(typed);
      await expect(code.getByRole('alert')).toHaveCount(0);
    }

    // Text after the one root makes the template a fragment, and the button is still the one.
    await typeCode(`${typed}\nafter`);
    await expect(sbPage.previewRoot()).toContainText('after');
    await expect(button).toHaveText('Typed 1');
  });

  test('a first edit that does not draw keeps the story as its file draws it, for the edits after it', async ({
    page,
  }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory(title, 'with-setup');
    await sbPage.viewAddonPanel('Controls');
    const code = sbPage.panelContent().getByTestId('story-code');
    const button = sbPage.previewRoot().getByRole('button');
    const typeCode = async (text: string) => {
      const editor = await editorOf(code);
      await editor.click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.insertText(text);
    };

    await typeCode('<NoSuchThing />');
    await expect(code.getByRole('alert')).toContainText('`<NoSuchThing>` on line 1');
    await expect(button).toHaveText('Clicked 0 times');
    await button.click();
    await expect(button).toHaveText('Clicked 1 times');

    await typeCode('<NoSuchOther />');
    await expect(code.getByRole('alert')).toContainText('`<NoSuchOther>` on line 1');
    await expect(button).toHaveText('Clicked 1 times');
  });

  test('a listener that is an array runs at the event, as a single-file component runs it', async ({
    page,
  }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory(title, 'with-setup');
    await sbPage.viewAddonPanel('Controls');
    const editor = await editorOf(sbPage.panelContent().getByTestId('story-code'));
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    // A bundled Vue takes `[count++]` for the name of a handler and runs it as it draws.
    await page.keyboard.insertText(
      '<button type="button" @click="[count++, count++]">Typed {{ count }}</button>'
    );
    const button = sbPage.previewRoot().getByRole('button');
    await expect(button).toHaveText('Typed 0');
    await button.click();
    await expect(button).toHaveText('Typed 2');
  });

  test('the controls are of the element the caret is in, and write into the template', async ({
    page,
  }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory(title, 'with-subcomponents');
    await sbPage.viewAddonPanel('Controls');
    const panel = sbPage.panelContent();
    const code = panel.getByTestId('story-code');
    const editor = code.locator('.cm-content');
    const head = panel.locator('thead th:first-of-type');
    await expect(head).toHaveText('<BaseLayout>');

    await code.locator('pre[tabindex]').getByText('<status-badge').click();
    await expect(head).toHaveText('<status-badge>');
    await panel.getByRole('radio', { name: 'warning' }).click();
    await expect(editor).toContainText('<status-badge label="New" tone="warning" />');
    await expect(sbPage.previewRoot().locator('.status-badge--warning')).toContainText('New');

    await editor.focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(editor).toContainText('<status-badge label="New" tone="info" />');
    await expect(panel.getByRole('radio', { name: 'info' })).toBeChecked();
  });

  test('a click is logged under its arg after a control wrote the code of a default render', async ({
    page,
  }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('example/button', 'primary');
    await sbPage.viewAddonPanel('Controls');
    const panel = sbPage.panelContent();
    const code = panel.getByTestId('story-code');
    await expect(code).toContainText('@click="onClick"');

    await panel.locator('textarea[name=label]').fill('Set here');
    await expect(code).toContainText('label="Set here"');
    await sbPage.viewAddonPanel('Actions');
    await sbPage.previewRoot().getByRole('button').click();
    await expect(sbPage.panelContent().locator('span', { hasText: 'onClick:' })).toBeVisible();
  });

  test('the code offers what a tag can write, as a template writes it', async ({ page }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory(title, 'with-subcomponents');
    await sbPage.viewAddonPanel('Controls');
    const editor = await editorOf(sbPage.panelContent().getByTestId('story-code'));
    const list = page.locator('.cm-tooltip-autocomplete');

    await editor.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type('\n<status-badge ');
    await expect(list).toContainText('dismissible');
    await expect(list).not.toContainText('default');
    await page.keyboard.type('dism');
    await page.keyboard.press('Enter');
    await expect(editor).toContainText('<status-badge @dismiss=""');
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
