import { expect, test } from '@playwright/test';
import process from 'process';

import { SbPage } from '../e2e-sandbox/util.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:6006';

test.describe('navigating', () => {
  test('opens a sidebar leaf in a new tab without navigating the current page', async ({
    page,
  }) => {
    await page.goto(`${storybookUrl}?path=/story/example-button--primary&custom=a%26b%23c`);
    const link = page.locator('[data-item-id="example-button--docs"]').getByRole('link');
    await expect(link).toBeVisible();
    const url = page.url();

    for (const press of ['modified', 'middle'] as const) {
      const [tab] = await Promise.all([
        page.context().waitForEvent('page'),
        press === 'modified'
          ? link.click({ modifiers: ['ControlOrMeta'] })
          : link.click({ button: 'middle' }),
      ]);
      await expect(tab).toHaveURL((url) => {
        return (
          url.searchParams.get('path') === '/docs/example-button--docs' &&
          url.searchParams.get('custom') === 'a&b#c'
        );
      });
      await expect(page).toHaveURL(url);
      await tab.close();
    }
  });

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
