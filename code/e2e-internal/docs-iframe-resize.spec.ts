import { expect, test } from '@playwright/test';

import { PREVIEW_STORY_TIMEOUT, waitForPreviewReady } from './helpers.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:6006';
const preview = (page: Parameters<typeof test>[0] extends never ? never : any) =>
  page.frameLocator('#storybook-preview-iframe');

test.describe('Docs story iframe resizing', () => {
  test.setTimeout(60_000);

  test('resizes content as it grows and shrinks, including while zoomed', async ({ page }) => {
    await page.goto(
      `${storybookUrl}/?path=/story/docs-iframe-resize-lifecycle--docs-story-block-auto-resizes-e2-e`
    );
    await expect(page.locator('#storybook-preview-iframe')).toBeVisible();
    await waitForPreviewReady(page);

    const canvas = preview(page);
    const iframe = canvas.locator('iframe[title="Primary Button"]');
    const story = canvas.frameLocator('iframe[title="Primary Button"]');
    const container = canvas.locator('[data-testid="docs-story-iframe-container"]');

    await expect(story.locator('#storybook-root')).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    await story.locator('#storybook-root').evaluate((root) => {
      const content = document.createElement('div');
      content.dataset.testid = 'e2e-resize-content';
      content.style.cssText = 'width: 280px; height: 360px';
      root.append(content);
    });

    await expect
      .poll(() => container.evaluate((element) => Number.parseInt((element as HTMLElement).style.height, 10)))
      .toBeGreaterThan(300);

    await canvas.getByRole('button', { name: 'Toggle zoom' }).click();
    await expect(story.locator('body')).toHaveCSS('transform', 'matrix(0.5, 0, 0, 0.5, 0, 0)');
    const beforeZoomedGrowth = await container.evaluate(
      (element) => Number.parseInt((element as HTMLElement).style.height, 10)
    );
    await story.locator('[data-testid="e2e-resize-content"]').evaluate((element) => {
      (element as HTMLElement).style.height = '480px';
    });
    await expect
      .poll(() => container.evaluate((element) => Number.parseInt((element as HTMLElement).style.height, 10)))
      .toBeGreaterThan(beforeZoomedGrowth);

    await canvas.getByRole('button', { name: 'Toggle zoom' }).click();
    await expect(story.locator('body')).not.toHaveCSS('transform', 'matrix(0.5, 0, 0, 0.5, 0, 0)');
    const beforeShrink = await container.evaluate(
      (element) => Number.parseInt((element as HTMLElement).style.height, 10)
    );
    await story.locator('[data-testid="e2e-resize-content"]').evaluate((element) => {
      (element as HTMLElement).style.height = '80px';
    });
    await expect
      .poll(() => container.evaluate((element) => Number.parseInt((element as HTMLElement).style.height, 10)))
      .toBeLessThan(beforeShrink);

    await expect(iframe).toBeVisible();
    await canvas.getByRole('button', { name: 'Switch Docs story' }).click();
    await expect(canvas.locator('iframe[title="Secondary Button"]')).toBeVisible();
    await expect(
      canvas.frameLocator('iframe[title="Secondary Button"]').locator('#storybook-root')
    ).toBeVisible({ timeout: PREVIEW_STORY_TIMEOUT });
  });

  test('keeps explicitly configured iframe heights fixed', async ({ page }) => {
    await page.goto(
      `${storybookUrl}/?path=/story/docs-iframe-resize-lifecycle--docs-story-block-fixed-height-e2-e`
    );
    await waitForPreviewReady(page);

    const canvas = preview(page);
    const iframe = canvas.locator('iframe[title="Fixed-height Button"]');
    const story = canvas.frameLocator('iframe[title="Fixed-height Button"]');
    const container = canvas.locator('[data-testid="docs-story-iframe-container"]');

    await expect(story.locator('#storybook-root')).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    await expect(container).toHaveCSS('height', '300px');
    await story.locator('#storybook-root').evaluate((root) => {
      const content = document.createElement('div');
      content.style.cssText = 'width: 280px; height: 700px';
      root.append(content);
    });
    await expect(container).toHaveCSS('height', '300px');
    await expect(iframe).toBeVisible();
  });

  test('keeps simultaneous Docs iframe measurements independent', async ({ page }) => {
    await page.goto(
      `${storybookUrl}/?path=/story/docs-iframe-resize-lifecycle--multiple-frames-resize-independently-e2-e`
    );
    await waitForPreviewReady(page);

    const canvas = preview(page);
    const first = canvas.frameLocator('iframe[title="First Docs iframe"]');
    const second = canvas.frameLocator('iframe[title="Second Docs iframe"]');
    const firstHeight = canvas.getByTestId('first-height');
    const secondHeight = canvas.getByTestId('second-height');

    await expect(first.locator('#storybook-root')).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    await expect(second.locator('#storybook-root')).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    await first.locator('#storybook-root').evaluate((root) => {
      const content = document.createElement('div');
      content.dataset.testid = 'e2e-first-content';
      content.style.cssText = 'width: 240px; height: 360px';
      root.append(content);
    });
    await second.locator('#storybook-root').evaluate((root) => {
      const content = document.createElement('div');
      content.dataset.testid = 'e2e-second-content';
      content.style.cssText = 'width: 240px; height: 280px';
      root.append(content);
    });

    await expect.poll(() => firstHeight.textContent().then(Number)).toBeGreaterThan(300);
    await expect.poll(() => secondHeight.textContent().then(Number)).toBeGreaterThan(200);
    const secondBeforeFirstGrowth = Number(await secondHeight.textContent());
    const firstBeforeGrowth = Number(await firstHeight.textContent());

    await first.locator('[data-testid="e2e-first-content"]').evaluate((element) => {
      (element as HTMLElement).style.height = '480px';
    });
    await expect.poll(() => firstHeight.textContent().then(Number)).toBeGreaterThan(firstBeforeGrowth);
    await expect.poll(() => secondHeight.textContent().then(Number)).toBe(secondBeforeFirstGrowth);
  });
});
