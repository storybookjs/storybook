import { expect, test } from '@playwright/test';
import process from 'process';

import { PREVIEW_STORY_TIMEOUT, waitForPreviewReady } from './helpers.ts';

/**
 * Smoke tests for the internal Storybook UI (`code/.storybook`), not sandbox templates.
 *
 * Run locally (from repo root) with internal Storybook on port 6006:
 *   cd code && pnpm storybook:ui
 *   pnpm task e2e-tests-internal --no-link -s e2e-tests-internal
 *   # or: cd code && pnpm exec playwright test -c e2e-internal/playwright.config.ts
 */

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:6006';
const runsAgainstDevServer = !['build', 'static'].includes(process.env.STORYBOOK_TYPE || 'dev');

/** Stable core template story shipped with the internal UI. */
const STORY_PATH = '/story/core-basics--basic';

test.describe('internal Storybook UI', () => {
  test.setTimeout(60_000);

  test('loads a story in the preview iframe', async ({ page }) => {
    await page.goto(`${storybookUrl}/?path=${STORY_PATH}`);
    await expect(page.locator('#storybook-preview-iframe')).toBeVisible();
    await waitForPreviewReady(page);

    const preview = page.frameLocator('#storybook-preview-iframe');
    await expect(preview.getByRole('button', { name: 'Click Me!' })).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
  });

  test('Controls offers to save edits only on the dev server', async ({ page }) => {
    await page.goto(`${storybookUrl}/?path=/story/example-button--primary`);
    await waitForPreviewReady(page);
    const panel = page.locator('#storybook-panel-root');
    await panel.getByRole('tab', { name: /^Controls/ }).click();
    await panel.locator('#control-label').fill('Edited label');
    await expect(
      page.frameLocator('#storybook-preview-iframe').getByRole('button', { name: 'Edited label' })
    ).toBeVisible({ timeout: PREVIEW_STORY_TIMEOUT });
    await expect(panel.getByRole('button', { name: 'Save changes to story' })).toBeVisible({
      visible: runsAgainstDevServer,
    });
  });

  test('restricts which pages can embed the manager and the preview', async ({ request }) => {
    test.skip(!runsAgainstDevServer, 'Only the dev server sets frame-ancestors');

    const manager = await request.get(`${storybookUrl}/`);
    expect(manager.headers()['content-security-policy']).toContain("frame-ancestors 'self'");

    const preview = await request.get(`${storybookUrl}/iframe.html`);
    expect(preview.headers()['content-security-policy']).toContain("frame-ancestors 'self'");
  });
});
