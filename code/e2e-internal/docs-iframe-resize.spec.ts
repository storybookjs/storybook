import { expect, test, type Locator, type Page } from '@playwright/test';

import { PREVIEW_STORY_TIMEOUT, waitForPreviewReady } from './helpers.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:6006';
const preview = (page: Page) => page.frameLocator('#storybook-preview-iframe');
const readHeight = (locator: Locator) =>
  locator.evaluate((element) => Number.parseInt((element as HTMLElement).style.height, 10));
const readOutput = (locator: Locator) => locator.textContent().then(Number);

test.describe('Docs story iframe resizing', () => {
  test.setTimeout(60_000);

  test('resizes content as it grows and shrinks, including while zoomed', async ({ page }) => {
    await page.goto(
      `${storybookUrl}/?path=/story/addons-docs-iframe-resize-lifecycle--docs-story-block-auto-resizes-test`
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

    await expect.poll(() => readHeight(container)).toBeGreaterThan(300);

    await story.locator('body').evaluate((body) => {
      body.style.setProperty('width', '100%', 'important');
      body.style.height = 'auto';
      body.style.transform = 'translateX(0px)';
      body.style.transformOrigin = 'center';
    });

    const heightBeforeUntrustedMessage = await readHeight(container);
    await canvas.locator('body').evaluate((body) => {
      const iframe = body.querySelector('iframe[title="Primary Button"]') as HTMLIFrameElement;
      window.dispatchEvent(
        new MessageEvent('message', {
          data: JSON.stringify({ context: 'iframe.resize', width: 320, height: 999 }),
          source: iframe.contentWindow,
          origin: 'https://untrusted.example',
        })
      );
    });
    await expect.poll(() => readHeight(container)).toBe(heightBeforeUntrustedMessage);

    const beforeZoomHeight = await readHeight(container);
    await canvas.getByRole('button', { name: 'Toggle zoom' }).click();
    await expect(story.locator('body')).toHaveCSS('transform', 'matrix(0.5, 0, 0, 0.5, 0, 0)');
    // The transform is applied synchronously, but the parent container height
    // is updated asynchronously after the iframe posts its next measurement.
    await expect.poll(() => readHeight(container)).toBeLessThan(beforeZoomHeight);
    const beforeZoomedGrowth = await readHeight(container);
    await story.locator('[data-testid="e2e-resize-content"]').evaluate((element) => {
      (element as HTMLElement).style.height = '480px';
    });
    await expect.poll(() => readHeight(container)).toBeGreaterThan(beforeZoomedGrowth);

    await canvas.getByRole('button', { name: 'Toggle zoom' }).click();
    await expect(story.locator('body')).not.toHaveCSS('transform', 'matrix(0.5, 0, 0, 0.5, 0, 0)');
    await expect
      .poll(() =>
        story.locator('body').evaluate((body) => ({
          width: body.style.getPropertyValue('width'),
          widthPriority: body.style.getPropertyPriority('width'),
          height: body.style.getPropertyValue('height'),
          transform: body.style.getPropertyValue('transform'),
          transformOrigin: body.style.getPropertyValue('transform-origin'),
        }))
      )
      .toEqual({
        width: '100%',
        widthPriority: 'important',
        height: 'auto',
        transform: 'translateX(0px)',
        transformOrigin: 'center',
      });
    const beforeShrink = await readHeight(container);
    await story.locator('[data-testid="e2e-resize-content"]').evaluate((element) => {
      (element as HTMLElement).style.height = '80px';
    });
    await expect.poll(() => readHeight(container)).toBeLessThan(beforeShrink);

    await expect(iframe).toBeVisible();
    await canvas.getByRole('button', { name: 'Toggle zoom' }).click();
    await expect(story.locator('body')).toHaveCSS('transform', 'matrix(0.5, 0, 0, 0.5, 0, 0)');
    await canvas.getByRole('button', { name: 'Switch Docs story' }).click();
    const secondaryStory = canvas.frameLocator('iframe[title="Secondary Button"]');
    await expect(canvas.locator('iframe[title="Secondary Button"]')).toBeVisible();
    await expect(secondaryStory.locator('#storybook-root')).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    await expect(secondaryStory.locator('body')).toHaveCSS(
      'transform',
      'matrix(0.5, 0, 0, 0.5, 0, 0)'
    );
    await canvas.getByRole('button', { name: 'Toggle zoom' }).click();
    await expect(secondaryStory.locator('body')).not.toHaveCSS(
      'transform',
      'matrix(0.5, 0, 0, 0.5, 0, 0)'
    );
  });

  test('keeps explicitly configured iframe heights fixed', async ({ page }) => {
    await page.goto(
      `${storybookUrl}/?path=/story/addons-docs-iframe-resize-lifecycle--docs-story-block-fixed-height-test`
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
      `${storybookUrl}/?path=/story/addons-docs-iframe-resize-lifecycle--multiple-frames-resize-independently-test`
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

    await expect.poll(() => readOutput(firstHeight)).toBeGreaterThan(300);
    await expect.poll(() => readOutput(secondHeight)).toBeGreaterThan(200);
    const secondBeforeFirstGrowth = await readOutput(secondHeight);
    const firstBeforeGrowth = await readOutput(firstHeight);

    await first.locator('[data-testid="e2e-first-content"]').evaluate((element) => {
      (element as HTMLElement).style.height = '480px';
    });
    await expect.poll(() => readOutput(firstHeight)).toBeGreaterThan(firstBeforeGrowth);
    await expect.poll(() => readOutput(secondHeight)).toBe(secondBeforeFirstGrowth);
  });

  test('ignores stale messages after rapid iframe replacement and measures late content', async ({
    page,
  }) => {
    await page.goto(
      `${storybookUrl}/?path=/story/addons-docs-iframe-resize-lifecycle--multiple-frames-resize-independently-test`
    );
    await waitForPreviewReady(page);

    const canvas = preview(page);
    const firstElement = canvas.locator('iframe[title="First Docs iframe"]');
    const firstStory = canvas.frameLocator('iframe[title="First Docs iframe"]');
    const firstHeight = canvas.getByTestId('first-height');

    await expect(firstStory.locator('#storybook-root')).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    await firstElement.evaluate((iframe) => {
      (window as any).__staleDocsIframeWindows = [iframe.contentWindow];
    });

    await canvas.getByRole('button', { name: 'Switch story' }).click();
    await firstElement.evaluate((iframe) => {
      (window as any).__staleDocsIframeWindows.push(iframe.contentWindow);
    });
    await canvas.getByRole('button', { name: 'Switch story' }).click();

    await expect(firstStory.locator('#storybook-root')).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    await expect.poll(() => readOutput(firstHeight)).toBeGreaterThan(0);
    const heightAfterReplacement = await readOutput(firstHeight);

    await canvas.locator('body').evaluate(() => {
      for (const source of (window as any).__staleDocsIframeWindows) {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: JSON.stringify({ context: 'iframe.resize', width: 240, height: 999 }),
            source,
            origin: window.location.origin,
          })
        );
      }
    });
    await expect.poll(() => readOutput(firstHeight)).toBe(heightAfterReplacement);

    const replacementRoot = firstStory.locator('#storybook-root');
    const heightBeforeImage = await readOutput(firstHeight);
    await replacementRoot.evaluate((root) => {
      const image = document.createElement('img');
      image.dataset.testid = 'e2e-lazy-image';
      image.loading = 'lazy';
      image.src =
        'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="240" height="220"%3E%3Crect width="240" height="220" fill="red"/%3E%3C/svg%3E';
      root.append(image);
    });
    const lazyImage = firstStory.locator('[data-testid="e2e-lazy-image"]');
    await lazyImage.scrollIntoViewIfNeeded();
    await expect
      .poll(() => lazyImage.evaluate((image) => (image as HTMLImageElement).naturalHeight))
      .toBe(220);
    await expect.poll(() => readOutput(firstHeight)).toBeGreaterThan(heightBeforeImage);

    const heightBeforeDelayedContent = await readOutput(firstHeight);
    await replacementRoot.evaluate((root) => {
      const content = document.createElement('section');
      content.dataset.testid = 'e2e-delayed-content';
      content.style.cssText = 'width: 240px; height: 140px';
      content.textContent = 'Delayed component content';
      requestAnimationFrame(() => requestAnimationFrame(() => root.append(content)));
    });
    await expect.poll(() => readOutput(firstHeight)).toBeGreaterThan(heightBeforeDelayedContent);
  });
});
