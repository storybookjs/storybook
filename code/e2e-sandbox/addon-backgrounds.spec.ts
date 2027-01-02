import { expect, test } from '@playwright/test';
import process from 'process';

import { SbPage } from './util.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:8001';
const templateName = process.env.STORYBOOK_TEMPLATE_NAME || '';

test.describe('addon-backgrounds', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(storybookUrl);
    await new SbPage(page, expect).waitUntilLoaded();
  });

  const backgroundToolbarSelector = '[aria-label="Preview background"]';
  const gridToolbarSelector = '[aria-label="Grid visibility"]';

  test('should have a dark background', async ({ page }) => {
    const sbPage = new SbPage(page, expect);

    await sbPage.navigateToStory('example/button', 'primary');
    await sbPage.selectToolbar(backgroundToolbarSelector, 'text=/dark/');

    await expect(sbPage.getCanvasBodyElement()).toHaveCSS('background-color', 'rgb(51, 51, 51)');
  });

  test('should apply a grid', async ({ page }) => {
    const sbPage = new SbPage(page, expect);

    await sbPage.navigateToStory('example/button', 'primary');
    await sbPage.selectToolbar(gridToolbarSelector);

    await expect(sbPage.getCanvasBodyElement()).toHaveCSS('background-image', /linear-gradient/);
  });

  test('button should appear for story pages', async ({ page }) => {
    const sbPage = new SbPage(page, expect);

    await sbPage.navigateToStory('example/button', 'primary');
    await expect(sbPage.page.locator(backgroundToolbarSelector)).toBeVisible();
  });

  test.describe('docs pages', () => {
    test('button should appear for attached docs pages', async ({ page }) => {
      const sbPage = new SbPage(page, expect);

      await sbPage.navigateToStory('example/button', 'docs');
      await expect(sbPage.page.locator(backgroundToolbarSelector)).toBeVisible();
    });

    test('should apply a dark background to MDX docs canvases', async ({ page }) => {
      const sbPage = new SbPage(page, expect);

      await sbPage.navigateToStory('addons/docs/docs2/button', 'canvas', 'docs');

      const canvases = sbPage.previewIframe().locator('.docs-story');
      await expect(canvases.first()).toBeVisible();
      await expect(canvases).toHaveCount(2);
      await expect(canvases.first()).not.toHaveCSS('background-color', 'rgb(51, 51, 51)');

      await sbPage.selectToolbar(backgroundToolbarSelector, 'text=/dark/');

      for (const canvas of await canvases.all()) {
        await expect(canvas).toHaveCSS('background-color', 'rgb(51, 51, 51)');
      }
    });

    test('button should appear for unattached .mdx files', async ({ page }) => {
      const sbPage = new SbPage(page, expect);

      // We start on the introduction page by default.
      await sbPage.page.waitForURL((url) =>
        url.search.includes(`path=/docs/configure-your-project--docs`)
      );

      await expect(sbPage.page.locator(backgroundToolbarSelector)).toBeVisible();
    });
  });
});
