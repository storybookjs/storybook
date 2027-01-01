import { expect, test } from '@playwright/test';
import process from 'process';
import { dedent } from 'ts-dedent';

import { SbPage, dropPreviewSnippets, isReactSandbox } from './util.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:8001';
const templateName = process.env.STORYBOOK_TEMPLATE_NAME || '';

test.describe('addon-docs', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(storybookUrl);
    await new SbPage(page, expect).waitUntilLoaded();
  });

  test('should show descriptions for stories', async ({ page }) => {
    const skipped = [
      // SSv6 does not render stories in the correct order in our sandboxes
      'internal\\/ssv6',
    ];
    test.skip(
      new RegExp(`^${skipped.join('|')}`, 'i').test(`${templateName}`),
      `Skipping ${templateName}, because of wrong ordering of stories on docs page`
    );

    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('addons/docs/docspage/basic', 'docs');
    const root = sbPage.previewRoot();

    const basicStory = root.locator('#anchor--addons-docs-docspage-basic--basic');
    await expect(basicStory).toContainText('A basic button');

    const anotherStory = root.locator('#anchor--addons-docs-docspage-basic--another');
    await expect(anotherStory).toContainText('Another button, just to show multiple stories');
  });

  test('should show source=code view for stories', async ({ page }) => {
    const skipped = [
      // SSv6 does not render stories in the correct order in our sandboxes
      'internal\\/ssv6',
    ];
    test.skip(
      new RegExp(`^${skipped.join('|')}`, 'i').test(`${templateName}`),
      `Skipping ${templateName}, because of wrong ordering of stories on docs page`
    );

    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('addons/docs/docspage/basic', 'docs');
    const root = sbPage.previewRoot();

    // Click on the third button which has the text "Show code"
    const showCodeButton = (await root.locator('button', { hasText: 'Show Code' }).all())[2];
    await showCodeButton.click();
    const sourceCode = root.locator('pre.prismjs');
    const expectedSource = dedent`{
      args: { label: 'Another' },
      parameters: {
        docs: {
          source: {
            type: 'code',
          },
        },
      },
      play: async () => {
        await new Promise((resolve) => resolve('Play function'));
      },
    }`;
    await expect(sourceCode).toHaveText(expectedSource);
  });

  test('should render errors', async ({ page }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('addons/docs/docspage/error', 'docs');
    const root = sbPage.previewRoot();

    const primaryStory = root.locator('#story--addons-docs-docspage-error--error-story--primary');
    await expect(primaryStory).toContainText('Story did something wrong');
  });

  test('should provide source snippet', async ({ page }) => {
    test.skip(
      /^(vue3|preact)/i.test(`${templateName}`),
      `Skipping ${templateName}, which does not support dynamic source snippets`
    );

    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('addons/docs/docspage/basic', 'docs');
    const root = sbPage.previewRoot();
    const toggles = root.locator('.docblock-code-toggle');

    const toggleCount = await toggles.count();
    for (let i = 0; i < toggleCount; i += 1) {
      const toggle = toggles.nth(i);
      await toggle.click();
    }

    const codes = root.locator('pre.prismjs');
    const codeCount = await codes.count();
    for (let i = 0; i < codeCount; i += 1) {
      const code = codes.nth(i);
      const text = await code.innerText();
      expect(text).not.toMatch(/^\(args\) => /);
    }
  });

  test('source snippet should not change in stories block', async ({ page }) => {
    const skipped = [
      'vue3',
      'vue-cli',
      'preact',
      // SSv6 does not render stories in the correct order in our sandboxes
      'internal\\/ssv6',
      // Angular bug: https://github.com/storybookjs/storybook/issues/21066
      'angular',
      // Lit seems to render incorrectly for our template-stories but not real stories
      //   - template: https://638db567ed97c3fb3e21cc22-ulhjwkqzzj.chromatic.com/?path=/docs/addons-docs-docspage-basic--docs
      //   - real: https://638db567ed97c3fb3e21cc22-ulhjwkqzzj.chromatic.com/?path=/docs/example-button--docs
      'lit-vite',
      'react-native-web',
    ];
    test.skip(
      new RegExp(`^${skipped.join('|')}`, 'i').test(`${templateName}`),
      `Skipping ${templateName}, which does not support dynamic source snippets`
    );

    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('addons/docs/docspage/basic', 'docs');
    test.skip(
      await page.evaluate(() =>
        Boolean((globalThis as { FEATURES?: { docgenServer?: boolean } }).FEATURES?.docgenServer)
      ),
      'Server docgen renders static source snippets'
    );
    const root = sbPage.previewRoot();
    const toggles = root.locator('.docblock-code-toggle');

    // Open up the first and second code toggle (i.e the "Basic" story outside and inside the Stories block)
    await toggles.nth(0).click();
    await toggles.nth(1).click();

    // Check they both say "Basic"
    const codes = root.locator('pre.prismjs');
    const primaryCode = codes.nth(0);
    const storiesCode = codes.nth(1);
    await expect(primaryCode).toContainText('Basic');
    await expect(storiesCode).toContainText('Basic');

    const labelControl = root.locator('textarea[name=label]');
    await labelControl.fill('Changed');
    await labelControl.blur();

    // Check the Primary one has changed
    await expect(primaryCode).toContainText('Changed');
    // Check the stories one still says "Basic"
    await expect(storiesCode).toContainText('Basic');
  });

  test('controls update a story rendered in an iframe', async ({ page }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('addons/docs/docspage/iframe', 'docs');
    const root = sbPage.previewRoot();

    const storyIframe = root.locator('.sbdocs-preview iframe').first();
    const storyFrame = storyIframe.contentFrame();
    const button = storyFrame.locator('#storybook-root button');
    await expect(button).toHaveText('Rendered in iframe');

    const labelControl = root.locator('textarea[name=label]');
    await labelControl.fill('Changed');
    await labelControl.blur();

    await expect(button).toHaveText('Changed');

    // Reload the story iframe and verify the args are reapplied (reload race fix).
    await storyIframe.evaluate((el: HTMLIFrameElement) => {
      el.contentDocument!.documentElement.dataset.beforeReload = 'true';
      el.contentWindow!.location.reload();
    });
    await expect(storyFrame.locator('html')).not.toHaveAttribute('data-before-reload', 'true');
    await expect(button).toHaveText('Changed', { timeout: 10000 });
  });

  // With server docgen the preview fills the story's snippet template with the current args, so
  // the snippet follows the controls in dev and in static builds alike.
  test('story snippets follow the controls in the Code panel and on the docs page', async ({
    page,
  }) => {
    test.skip(
      !(await page.evaluate(() =>
        Boolean((globalThis as { FEATURES?: { docgenServer?: boolean } }).FEATURES?.docgenServer)
      )),
      'Covers snippets filled from a server template; without server docgen, renderer source decorators make them'
    );
    test.skip(templateName.includes('react-native-web'), 'React Native has no Code panel snippet');
    test.skip(
      templateName.startsWith('lit-'),
      'The Lit sandbox Button is a lit template function, not a custom element in a Custom Elements Manifest, so its snippet is the story as written'
    );

    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('example/button', 'primary');
    await sbPage.viewAddonPanel('Code');
    await expect(sbPage.panelContent()).toContainText('Button');

    await sbPage.viewAddonPanel('Controls');
    await sbPage.panelContent().locator('textarea[name=label]').fill('Live snippet');
    await expect(sbPage.previewRoot()).toContainText('Live snippet');
    await sbPage.viewAddonPanel('Code');
    await expect(sbPage.panelContent()).toContainText('Live snippet');

    await sbPage.navigateToStory('example/button', 'docs');
    const root = sbPage.previewRoot();
    await root.locator('.docblock-code-toggle').first().click();
    const primaryCode = root.locator('pre.prismjs').first();
    await expect(primaryCode).toContainText('Button');

    const labelControl = root.locator('textarea[name=label]');
    await labelControl.fill('Live docs snippet');
    await labelControl.blur();
    await expect(primaryCode).toContainText('Live docs snippet');
  });

  // The manager fills the Code panel with the renderer's printer, which it bundles itself.
  test('the Code panel follows the controls without the snippet the preview sends', async ({
    page,
  }) => {
    test.skip(
      !(await page.evaluate(() =>
        Boolean((globalThis as { FEATURES?: { docgenServer?: boolean } }).FEATURES?.docgenServer)
      )),
      'The manager fills only snippets with a server template'
    );
    test.skip(templateName.includes('react-native-web'), 'React Native has no Code panel snippet');
    test.skip(
      templateName.startsWith('lit-'),
      'The Lit sandbox Button is a lit template function, not a custom element in a Custom Elements Manifest, so its snippet is the story as written'
    );

    await dropPreviewSnippets(page);
    await page.reload();
    const sbPage = new SbPage(page, expect);
    await sbPage.waitUntilLoaded();
    await sbPage.navigateToStory('example/button', 'primary');

    await sbPage.viewAddonPanel('Controls');
    await sbPage.panelContent().locator('textarea[name=label]').fill('Manager snippet');
    await expect(sbPage.previewRoot()).toContainText('Manager snippet');
    await sbPage.viewAddonPanel('Code');
    await expect(sbPage.panelContent()).toContainText('Manager snippet');
  });

  // Regression test for #28333: `useArgs` called from a story rendered in a <Stories>
  // block must update that story, not the page's primary story. The <Stories> renders
  // never re-render on their own arg changes, so the only live render is the primary.
  // We click Story B, then do a known update to the primary and wait for it: since args
  // updates are processed in order, once the primary shows its own marker Story B's
  // earlier click has been applied too — so it must not have leaked into the primary.
  test('useArgs updates the correct story inside a Stories block', async ({ page }) => {
    test.skip(!isReactSandbox(templateName), 'Controlled useArgs render is React-specific');

    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('stories/renderers/react/use-args', 'docs');
    const root = sbPage.previewRoot();

    // Autodocs renders Story A in <Primary>, then Story A and Story B in <Stories>.
    const primaryStory = root.locator('[data-testid="value"]').nth(0);
    const storyBInStoriesBlock = root.locator('[data-testid="value"]').nth(2);
    await expect(primaryStory).toHaveText('A: none');
    await expect(storyBInStoriesBlock).toHaveText('B: none');

    await storyBInStoriesBlock.click();
    await primaryStory.click();

    await expect(primaryStory).toContainText('clickedA');
    await expect(primaryStory).not.toContainText('clickedB');
  });

  test('should not run autoplay stories without parameter', async ({ page }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('addons/docs/docspage/autoplay', 'docs');

    const root = sbPage.previewRoot();
    const autoplayPre = root.locator('#story--addons-docs-docspage-autoplay--autoplay pre');
    await expect(autoplayPre).toHaveText('Play has run');

    const noAutoplayPre = root.locator('#story--addons-docs-docspage-autoplay--no-autoplay pre');
    await expect(noAutoplayPre).toHaveText('Play has not run');
  });

  test('should order entries correctly', async ({ page }) => {
    // TODO: This is broken in SSV6 Webpack. Context: https://github.com/storybookjs/storybook/issues/20941
    test.skip(
      templateName.includes('ssv6-webpack'),
      `${templateName} fails because of a known issue: https://github.com/storybookjs/storybook/issues/20941`
    );

    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('addons/docs/docspage/basic', 'docs');

    // The `<Primary>` block should render the "Basic" story, and the `<Stories/>` block should
    // render both the "Basic" and "Another" story
    const root = sbPage.previewRoot();
    const stories = root.locator('.sb-story button');

    await expect(stories).toHaveCount(3);
    await expect(stories.first()).toHaveText('Basic');
    await expect(stories.nth(1)).toHaveText('Basic');
    await expect(stories.last()).toHaveText('Another');
  });

  /* eslint-disable playwright/no-conditional-expect, playwright/no-conditional-in-test */
  test('should resolve react to the correct version', async ({ page }) => {
    test.skip(
      templateName?.includes('nextjs') || templateName?.includes('nuxt'),
      'TODO: remove this once sandboxes are synced (SOON!!)'
    );
    // Arrange - Navigate to MDX docs
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('addons/docs/docs2/resolvedreact', 'mdx', 'docs');
    const root = sbPage.previewRoot();

    // Arrange - Setup expectations
    let expectedReactVersionRange = /^19/;
    if (
      templateName.includes('internal/react18-webpack-babel') ||
      templateName.includes('preact-vite/10-ts') ||
      templateName.includes('react-webpack/18-ts')
    ) {
      expectedReactVersionRange = /^18/;
    }

    // Arrange - Get the actual versions
    const mdxReactVersion = root.getByTestId('mdx-react');
    const mdxReactDomVersion = root.getByTestId('mdx-react-dom');
    const mdxReactDomServerVersion = root.getByTestId('mdx-react-dom-server');
    const componentReactVersion = root.getByTestId('component-react');
    const componentReactDomVersion = root.getByTestId('component-react-dom');
    const componentReactDomServerVersion = root.getByTestId('component-react-dom-server');

    // Assert - The versions are in the expected range
    await expect(mdxReactVersion).toHaveText(expectedReactVersionRange);
    await expect(componentReactVersion).toHaveText(expectedReactVersionRange);
    await expect(mdxReactDomVersion).toHaveText(expectedReactVersionRange);
    await expect(componentReactDomVersion).toHaveText(expectedReactVersionRange);
    if (!templateName.includes('preact')) {
      // preact/compat alias doesn't have a version export in react-dom/server
      await expect(mdxReactDomServerVersion).toHaveText(expectedReactVersionRange);
      await expect(componentReactDomServerVersion).toHaveText(expectedReactVersionRange);
    }

    // Arrange - Navigate to autodocs
    await sbPage.navigateToStory('addons/docs/docs2/resolvedreact', 'docs');

    // Arrange - Get the actual versions
    const autodocsReactVersion = root.getByTestId('react');
    const autodocsReactDomVersion = root.getByTestId('react-dom');
    const autodocsReactDomServerVersion = root.getByTestId('react-dom-server');

    // Assert - The versions are in the expected range
    await expect(autodocsReactVersion).toHaveText(expectedReactVersionRange);
    await expect(autodocsReactDomVersion).toHaveText(expectedReactVersionRange);
    if (!templateName.includes('preact')) {
      await expect(autodocsReactDomServerVersion).toHaveText(expectedReactVersionRange);
    }

    // Arrange - Navigate to story
    await sbPage.navigateToStory('addons/docs/docs2/resolvedreact', 'story');

    // Arrange - Get the actual versions
    const storyReactVersion = root.getByTestId('react');
    const storyReactDomVersion = root.getByTestId('react-dom');
    const storyReactDomServerVersion = root.getByTestId('react-dom-server');

    // Assert - The versions are in the expected range
    await expect(storyReactVersion).toHaveText(expectedReactVersionRange);
    await expect(storyReactDomVersion).toHaveText(expectedReactVersionRange);
    if (!templateName.includes('preact')) {
      await expect(storyReactDomServerVersion).toHaveText(expectedReactVersionRange);
    }
  });

  /* eslint-enable playwright/no-conditional-expect, playwright/no-conditional-in-test */

  test('should have stories from multiple CSF files in autodocs', async ({ page }) => {
    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('/addons/docs/multiple-csf-files-same-title', 'docs');
    const root = sbPage.previewRoot();

    const storyHeadings = root.locator('.sb-anchor > h3');
    await expect(storyHeadings).toHaveCount(6);
    await expect(storyHeadings).toHaveText([
      'Default A',
      'Span Content',
      'Code Content',
      'Default B',
      'H 1 Content',
      'H 2 Content',
    ]);
  });

  // We want to avoid the docs page crashing when JSX elements are part of args table
  test('should show JSX elements in docs page', async ({ page }) => {
    test.skip(!isReactSandbox(templateName), 'This is a React only feature');

    const sbPage = new SbPage(page, expect);
    await sbPage.navigateToStory('/stories/renderers/react/jsx-docgen', 'docs');
    const root = sbPage.previewRoot();
    await expect(root.getByText('children').first()).toBeVisible();
  });

  test('should reset scroll position between pages', async ({ page }) => {
    const sbPage = new SbPage(page, expect);

    // Open a long docs page and scroll it down. The preview is rendered inside the iframe, so the
    // scroll lives on the iframe's documentElement (see WebView.prepareForDocs).
    await sbPage.navigateToStory('addons/docs/docspage/basic', 'docs');

    const documentElement = sbPage.previewIframe().locator('html');
    await documentElement.evaluate((el) => {
      el.scrollTop = 100000;
    });

    // Confirm the page actually scrolled, otherwise the reset assertion below would be meaningless.
    await expect.poll(() => documentElement.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

    // Navigate to a different docs page by clicking its link in the sidebar.
    await sbPage.navigateToStory('example/button', 'docs');

    await expect.poll(() => documentElement.evaluate((el) => el.scrollTop)).toBe(0);
  });
});
