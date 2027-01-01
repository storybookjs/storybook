import { expect, test } from '@playwright/test';
import process from 'process';

import { SbPage } from '../e2e-sandbox/util.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:6006';

test.describe('navigating', () => {
  test('a URL with a partial storyId will redirect to the first story', async ({ page }) => {
    // this is purposefully not using the SbPage class, and the URL is a partial (it does not contain the full storyId)
    await page.goto(`${storybookUrl}?path=/story/example-button`);

    const sbPage = new SbPage(page, expect);

    await sbPage.waitUntilLoaded();

    await page.waitForFunction(() =>
      window.document.location.href.match('/docs/example-button--docs')
    );

    expect(sbPage.page.url()).toContain('/docs/example-button--docs');
  });

  test('a URL with the title id of an unattached docs page redirects to the page', async ({
    page,
  }) => {
    await page.goto(`${storybookUrl}?path=/docs/brand-typography`);

    const sbPage = new SbPage(page, expect);
    await sbPage.waitUntilLoaded();

    await page.waitForFunction(() =>
      window.document.location.href.match('/docs/brand-typography--docs')
    );
    await expect(sbPage.previewIframe().getByRole('heading', { name: 'Monospace' })).toBeVisible();
  });

  test('searching for "typography" surfaces the brand typography docs entry', async ({ page }) => {
    await page.goto(storybookUrl);

    const searchField = page.locator('#storybook-explorer-searchfield');
    await expect(searchField).toBeVisible();
    await searchField.fill('typography');

    await expect(page.locator('[data-id="brand-typography--docs"]')).toBeVisible();
    await expect(page.locator('[data-id="brand-typography"]')).toBeHidden();
  });

  test('the active search result is outlined in forced-colors mode only', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto(storybookUrl);

    const searchField = page.locator('#storybook-explorer-searchfield');
    await searchField.fill('button');

    const results = page.locator('.search-result-item');
    await expect(results.nth(1)).toBeVisible();

    const highlightColor = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.color = 'Highlight';
      document.body.append(probe);
      const { color } = getComputedStyle(probe);
      probe.remove();
      return color;
    });

    await searchField.press('ArrowDown');
    await expect(results.nth(0)).toHaveAttribute('aria-selected', 'true');
    await expect(results.nth(0)).toHaveCSS('outline-style', 'solid');
    await expect(results.nth(0)).toHaveCSS('outline-width', '2px');
    await expect(results.nth(0)).toHaveCSS('outline-offset', '-2px');
    await expect(results.nth(0)).toHaveCSS('outline-color', highlightColor);
    await expect(results.nth(1)).toHaveCSS('outline-style', 'none');

    await results.nth(1).hover();
    await expect(results.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(results.nth(1)).toHaveCSS('outline-style', 'solid');
    await expect(results.nth(1)).toHaveCSS('outline-width', '2px');
    await expect(results.nth(1)).toHaveCSS('outline-offset', '-2px');
    await expect(results.nth(1)).toHaveCSS('outline-color', highlightColor);
    await expect(results.nth(0)).toHaveCSS('outline-style', 'none');

    await searchField.press('ArrowDown');
    await expect(results.nth(2)).toHaveAttribute('aria-selected', 'true');
    await expect(results.nth(2)).toHaveCSS('outline-style', 'solid');
    await expect(results.nth(1)).toHaveCSS('outline-style', 'none');

    await page.emulateMedia({ forcedColors: 'none' });
    await expect(results.nth(2)).toHaveAttribute('aria-selected', 'true');
    await expect(results.nth(2)).toHaveCSS('outline-style', 'none');
  });

  test.describe('docs story anchor navigation', () => {
    test('a subheading in a story can be searched and renders the subheading in a search result item', async ({
      page,
    }) => {
      await page.goto(`${storybookUrl}`);
      await page.getByRole('searchbox').fill('Monospace');

      const searchItem = page.getByRole('option', {
        name: 'Typography / Monospace brand',
        exact: true,
      });
      await expect(searchItem).toBeVisible();
      await expect(
        page.getByRole('option', {
          name: 'Typography / Sans-serif brand',
          exact: true,
        })
      ).toBeHidden();
    });

    test('a subheading gets scrolled into view when navigating to an anchor link on the current docs page', async ({
      page,
    }) => {
      await page.goto(`${storybookUrl}?path=/docs/brand-typography--docs`);

      const sbPage = new SbPage(page, expect);
      await sbPage.waitUntilLoaded();

      await page.getByRole('searchbox').fill('Monospace');

      await page
        .getByRole('option', {
          name: 'Typography / Monospace brand',
          exact: true,
        })
        .click();
      await sbPage.waitUntilLoaded();

      const subheading = sbPage.previewIframe().getByRole('heading', { name: 'Monospace' });

      await expect(subheading).toBeVisible();

      // Wait for smooth scroll to finish and verify the heading is near the top
      await expect
        .poll(() => subheading.evaluate((el) => el.getBoundingClientRect().top), {
          intervals: [300],
        })
        .toBeLessThan(50);
    });

    test('a subheading gets scrolled into view when navigating to a different story', async ({
      page,
    }) => {
      await page.goto(`${storybookUrl}?path=/docs/brand-typography--docs`);

      const sbPage = new SbPage(page, expect);
      await sbPage.waitUntilLoaded();

      await page.getByRole('searchbox').fill('Primary');
      await page
        .getByRole('option', {
          name: 'Docs / Primary Example / Button',
          exact: true,
        })
        .click();

      await sbPage.waitUntilLoaded();

      const subheading = sbPage.previewIframe().getByRole('heading', { name: 'Primary' });

      await expect(subheading).toBeVisible();

      // Wait for smooth scroll to finish and verify the heading is near the top
      await expect
        .poll(() => subheading.evaluate((el) => el.getBoundingClientRect().top), {
          intervals: [300],
        })
        .toBeLessThan(50);
    });
  });
});
