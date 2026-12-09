import { type Locator, type Page, expect, test } from '@playwright/test';
import process from 'process';

import { editorOf } from './editor.ts';
import { SbPage } from './util.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:6006';
const templateName = process.env.STORYBOOK_TEMPLATE_NAME;

test.describe('Svelte', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(storybookUrl);
    await new SbPage(page, expect).waitUntilLoaded();
  });

  test.skip(!templateName?.includes('svelte'), 'Only run these tests on Svelte');

  test('Decorators are excluded from generated source code', async ({ page }) => {
    const sbPage = new SbPage(page, expect);

    await sbPage.navigateToStory('stories/renderers/svelte/decorators', 'docs');
    const root = sbPage.previewRoot();
    const sourceCode = root.getByTestId('story-code').first();
    await expect(sourceCode).toHaveText('<Button />', { useInnerText: true });
  });

  test.describe('Typing in the markup of a story', () => {
    const typeCode = async (page: Page, code: Locator, typed: string) => {
      const editor = await editorOf(code);
      await editor.click();
      await page.keyboard.press('ControlOrMeta+a');
      // Put in as a whole: a key that types `>` has the editor close the tag.
      await page.keyboard.insertText(typed);
    };

    test('draws a story of a .stories.svelte file, and says what does not compile', async ({
      page,
    }) => {
      const sbPage = new SbPage(page, expect);
      await sbPage.navigateToStory(
        'stories/renderers/svelte/svelte-csf/templating',
        'static-template'
      );
      const code = sbPage.panelContent().getByTestId('story-code');
      const typed = sbPage.previewRoot().getByTestId('typed');

      await typeCode(
        page,
        code,
        '{#each [1, 2] as n}<h2 data-testid="typed">Typed {n}</h2>{/each}'
      );
      await expect(typed).toHaveText(['Typed 1', 'Typed 2']);

      await page.keyboard.press('Enter');
      await page.keyboard.type('{#if}');
      await expect(code.getByRole('alert')).toHaveText('This does not compile: see line 2.');
      await expect(typed).toHaveText(['Typed 1', 'Typed 2']);
    });

    // A story drawn by its args has their controls until someone puts the caret in its code; then
    // the controls are of the element the caret is in, and write into the markup.
    test("a control sets the arg until the markup is touched, then writes into it, and the code offers its file's components", async ({
      page,
    }) => {
      const sbPage = new SbPage(page, expect);
      await sbPage.navigateToStory(
        'stories/renderers/svelte/decorators',
        'with-default-red-border'
      );
      const panel = sbPage.panelContent();
      const code = panel.getByTestId('story-code');
      const head = panel.locator('thead th:first-of-type');
      await expect(head).toHaveText('Name', { timeout: 30000 });

      await panel
        .getByRole('row', { name: /^text / })
        .getByRole('button', { name: 'Set string' })
        .click();
      await panel.locator('textarea[name=text]').fill('Set here');
      await expect(sbPage.previewRoot().getByRole('button', { name: 'Set here: 0' })).toBeVisible();
      await expect(code).toHaveText('<Button text="Set here" />', { useInnerText: true });

      const editor = await editorOf(code);
      await expect(head).toHaveText('<Button>');
      await panel.locator('textarea[name=text]').fill('Written here');
      await expect(editor).toHaveText('<Button text="Written here" />', { useInnerText: true });
      await expect(
        sbPage.previewRoot().getByRole('button', { name: 'Written here: 0' })
      ).toBeVisible();

      await editor.click();
      await page.keyboard.press('ControlOrMeta+End');
      await page.keyboard.press('Enter');
      await page.keyboard.type('<');
      await expect(page.getByRole('option', { name: 'Button' })).toBeVisible();
    });

    test('draws a story of a CSF file on its docs page', async ({ page }) => {
      const sbPage = new SbPage(page, expect);
      await sbPage.navigateToStory('stories/renderers/svelte/decorators', 'docs');
      const root = sbPage.previewRoot();

      await typeCode(page, root.getByTestId('story-code').first(), '<Button text="Typed" />');

      await expect(root.getByRole('button', { name: 'Typed: 0' }).first()).toBeVisible();
    });

    test('an edit of only a value keeps what the story holds: what is open, typed, focused and scrolled', async ({
      page,
    }) => {
      const sbPage = new SbPage(page, expect);
      await sbPage.navigateToStory(
        'stories/renderers/svelte/svelte-csf/templating',
        'static-template'
      );
      const code = sbPage.panelContent().getByTestId('story-code');
      const root = sbPage.previewRoot();
      await typeCode(
        page,
        code,
        [
          '<details data-testid="details"><summary>More</summary>Inside</details>',
          '<input data-testid="name" placeholder="Name" />',
          '<div data-testid="scroller" style="height: 40px; overflow: auto"><p style="height: 400px">Long</p></div>',
        ].join('\n')
      );
      const name = root.getByTestId('name');
      const scroller = root.getByTestId('scroller');
      await root.getByText('More').click();
      await name.fill('Ada');
      await scroller.evaluate((element) => (element.scrollTop = 100));

      // Type inside the placeholder, after `Name`.
      await code.getByText('placeholder').click();
      await page.keyboard.press('End');
      for (let i = 0; i < '" />'.length; i++) {
        await page.keyboard.press('ArrowLeft');
      }
      await page.keyboard.type(' here');

      await expect(name).toHaveAttribute('placeholder', 'Name here');
      await expect(root.getByTestId('details')).toHaveAttribute('open');
      await expect(name).toHaveValue('Ada');
      expect(await scroller.evaluate((element) => element.scrollTop)).toBe(100);

      // Typing takes the focus to the code, so an edit that comes while the story has it keeps it.
      await name.focus();
      await name.evaluate((element) => {
        const preview = (element.ownerDocument.defaultView as any).__STORYBOOK_PREVIEW__;
        const storyId = 'stories-renderers-svelte-svelte-csf-templating--static-template';
        return preview
          .storyCode({ storyId })
          .then(({ code }: { code: string }) =>
            preview.updateStoryCode({ storyId, code: code.replace('Name here', 'Your name') })
          );
      });
      await expect(name).toHaveAttribute('placeholder', 'Your name');
      await expect(name).toBeFocused();
    });

    test('a control that writes a value into the code keeps the state of the story', async ({
      page,
    }) => {
      const sbPage = new SbPage(page, expect);
      await sbPage.navigateToStory(
        'stories/renderers/svelte/decorators',
        'with-default-red-border'
      );
      const panel = sbPage.panelContent();
      const code = panel.getByTestId('story-code');
      const root = sbPage.previewRoot();
      await typeCode(page, code, '<Button text="Typed" />');
      await root.getByRole('button', { name: 'Typed: 0' }).click();
      await root.getByRole('button', { name: 'Typed: 1' }).click();

      await expect(panel.locator('thead th:first-of-type')).toHaveText('<Button>');
      await panel.locator('textarea[name=text]').fill('Set here');

      await expect(code).toHaveText('<Button text="Set here" />', { useInnerText: true });
      await expect(root.getByRole('button', { name: 'Set here: 2' })).toBeVisible();
    });

    test('an edit that changes the markup draws it afresh', async ({ page }) => {
      const sbPage = new SbPage(page, expect);
      await sbPage.navigateToStory(
        'stories/renderers/svelte/decorators',
        'with-default-red-border'
      );
      const code = sbPage.panelContent().getByTestId('story-code');
      const root = sbPage.previewRoot();
      await typeCode(page, code, '<Button text="Typed" />');
      await root.getByRole('button', { name: 'Typed: 0' }).click();

      await typeCode(page, code, '<Button text="Typed" />\n<Button text="Second" />');

      await expect(root.getByRole('button', { name: 'Typed: 0' })).toBeVisible();
      await expect(root.getByRole('button', { name: 'Second: 0' })).toBeVisible();
    });

    test('two stories of a docs page each keep their own values and state', async ({ page }) => {
      const sbPage = new SbPage(page, expect);
      await sbPage.navigateToStory('stories/renderers/svelte/decorators', 'docs');
      const root = sbPage.previewRoot();
      const codes = root.getByTestId('story-code');

      // The first story of the page is drawn twice, at the top too, so these are the next two.
      const story = (id: string) =>
        root.locator(`#story--stories-renderers-svelte-decorators--${id}-inner`);
      await typeCode(page, codes.nth(2), '<Button text="One" />');
      await story('with-bare-blue-border').getByRole('button', { name: 'One: 0' }).click();
      await typeCode(page, codes.nth(3), '<Button text="Two" />');
      await typeCode(page, codes.nth(2), '<Button text="Uno" />');

      await expect(story('with-bare-blue-border').getByRole('button')).toHaveText('Uno: 1');
      await expect(story('with-prepared-blue-border').getByRole('button')).toHaveText('Two: 0');
    });
  });

  // State passed to args stays reactive: it updates the story while the story's args have the
  // controls. Once someone puts the caret in the code, a control writes into it and the code draws
  // the story; a reset gives the story back its args.
  test('State passed to Svelte CSF args updates the story until a control writes into its code, and again after a reset', async ({
    page,
  }) => {
    const sbPage = new SbPage(page, expect);

    await sbPage.navigateToStory(
      'stories/renderers/svelte/svelte-csf/reactive-args',
      'module-state'
    );
    const root = sbPage.previewRoot();
    const count = root.getByTestId('count');
    const increment = root.getByRole('button', { name: 'Increment' });
    await expect(count).toHaveText('Count: 0');

    await increment.click();
    await expect(count).toHaveText('Count: 1');

    await sbPage.viewAddonPanel('Controls');
    const panel = sbPage.panelContent();
    const code = panel.getByTestId('story-code');
    const head = panel.locator('thead th:first-of-type');
    const countControl = panel.locator('#control-count');
    await expect(head).toHaveText('Name', { timeout: 30000 });
    await expect(countControl).toHaveValue('1');

    await editorOf(code);
    await expect(head).toHaveText('<Counter>');
    await countControl.fill('10');
    await expect(count).toHaveText('Count: 10');
    await expect(code).toHaveText('<Counter count={10} onIncrement={onIncrement} />', {
      useInnerText: true,
    });

    await increment.click();
    await expect(count).toHaveText('Count: 10');

    await panel.getByRole('button', { name: 'Reset code and controls' }).click();
    await expect(head).toHaveText('Name');
    await expect(count).not.toHaveText('Count: 10');

    await increment.click();
    await expect(count).toHaveText('Count: 3');
    await expect(countControl).toHaveValue('3');
  });

  test.describe('SvelteKit', () => {
    test.skip(!templateName?.includes('svelte-kit'), 'Only run this test on SvelteKit');

    test('Links are logged in Actions panel', async ({ page }) => {
      const sbPage = new SbPage(page, expect);

      await sbPage.navigateToStory('stories/frameworks/sveltekit/modules/hrefs', 'links');
      const root = sbPage.previewRoot();
      const link = root.locator('a', { hasText: 'Link to /basic-href' });
      await link.click();

      await sbPage.viewAddonPanel('Actions');
      const basicLogItem = page.locator('#storybook-panel-root [role="tabpanel"]', {
        hasText: `/basic-href`,
      });

      await expect(basicLogItem).toBeVisible();
      const complexLogItem = page.locator('#storybook-panel-root [role="tabpanel"]', {
        hasText: `/deep/nested`,
      });
      await expect(complexLogItem).toBeVisible();
    });

    test('goto are logged in Actions panel', async ({ page }) => {
      const sbPage = new SbPage(page, expect);

      await sbPage.navigateToStory('stories/frameworks/sveltekit/modules/navigation', 'goto');
      const root = sbPage.previewRoot();
      await sbPage.viewAddonPanel('Actions');

      const goto = root.locator('button', { hasText: 'goto' });
      await goto.click();

      const gotoLogItem = page.locator('#storybook-panel-root [role="tabpanel"]', {
        hasText: `/storybook-goto`,
      });
      await expect(gotoLogItem).toBeVisible();

      const invalidate = root.getByRole('button', { name: 'invalidate', exact: true });
      await invalidate.click();

      const invalidateLogItem = page.locator('#storybook-panel-root [role="tabpanel"]', {
        hasText: `/storybook-invalidate`,
      });
      await expect(invalidateLogItem).toBeVisible();

      const invalidateAll = root.getByRole('button', { name: 'invalidateAll' });
      await invalidateAll.click();

      const invalidateAllLogItem = page.locator('#storybook-panel-root [role="tabpanel"]', {
        hasText: `$app/navigation::invalidateAll`,
      });
      await expect(invalidateAllLogItem).toBeVisible();

      const replaceState = root.getByRole('button', { name: 'replaceState' });
      await replaceState.click();

      const replaceStateLogItem = page.locator('#storybook-panel-root [role="tabpanel"]', {
        hasText: `/storybook-replace-state`,
      });
      await expect(replaceStateLogItem).toBeVisible();

      const pushState = root.getByRole('button', { name: 'pushState' });
      await pushState.click();

      const pushStateLogItem = page.locator('#storybook-panel-root [role="tabpanel"]', {
        hasText: `/storybook-push-state`,
      });
      await expect(pushStateLogItem).toBeVisible();
    });

    test('a docs page fails when its inline stories set the mocks', async ({ page }) => {
      const sbPage = new SbPage(page, expect);

      await sbPage.navigateToStory(
        'stories/frameworks/sveltekit/modules/docs-page-shared-mocks',
        'docs'
      );
      const root = sbPage.previewRoot();

      await expect(
        root.getByText('SvelteKitMocksSharedOnDocsPageError', { exact: false }).first()
      ).toBeVisible();
      await expect(root.getByText('Welcome, Ada')).toHaveCount(0);
    });

    test('a docs page renders stories that set the mocks in iframes', async ({ page }) => {
      const sbPage = new SbPage(page, expect);

      await sbPage.navigateToStory(
        'stories/frameworks/sveltekit/modules/docs-page-isolated-mocks',
        'docs'
      );
      // The first story also renders as the primary story, so take the first of its iframes
      const storyFrame = (name: string) =>
        sbPage
          .previewIframe()
          .frameLocator(
            `#iframe--stories-frameworks-sveltekit-modules-docs-page-isolated-mocks--${name}`
          )
          .first();

      await expect(storyFrame('logged-out').getByText('Please log in')).toBeVisible();
      await expect(storyFrame('logged-in').getByText('Welcome, Ada')).toBeVisible();
    });
  });
});
