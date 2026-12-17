import { execFile } from 'child_process';
import { join } from 'node:path';
import process from 'process';
import { promisify } from 'util';

import { type FrameLocator, type Locator, type Page, expect, test } from '@playwright/test';

import { PREVIEW_STORY_TIMEOUT, waitForPreviewReady } from './helpers.ts';

/**
 * Preview frames with their own panels, on real previews, against the demo page of the internal
 * Storybook UI (`code/.storybook/preview-instances-demo.tsx`, dev server only).
 *
 * Run locally (from `code/`) with the internal Storybook running:
 *   STORYBOOK_URL=http://localhost:6006 yarn playwright test -c e2e-internal/playwright.config.ts e2e-internal/preview-instances.spec.ts
 */

const storybookUrl = (process.env.STORYBOOK_URL || 'http://localhost:6006').replace(/\/$/, '');
const runsAgainstDevServer = !['build', 'static'].includes(process.env.STORYBOOK_TYPE || 'dev');

const DEMO_PATH = '/?path=/preview-instances/';
const BUTTON_STORY_ID = 'example-button--primary';
const STEPS_STORY_ID = 'core-component-test-basics--type-and-clear';
const CANVAS = '#storybook-preview-iframe';
const FRAMES_TIMEOUT = 60_000;
const EDITED_ARGS_PARAM = /args=label:Edited(\+|%20)in(\+|%20)C/;
const MARKER = '__previewInstancesE2eMarker';

// Events a panel or a tool of the page would send its canvas.
const PAGE_EVENTS = [
  'updateStoryArgs',
  'resetStoryArgs',
  'updateGlobals',
  'storybook/actions/action-event',
  'storybook/instrumenter/start',
  'storybook/instrumenter/back',
  'storybook/instrumenter/goto',
  'storybook/instrumenter/next',
  'storybook/instrumenter/end',
];

type FrameName = 'A' | 'B' | 'C';

declare global {
  interface Window {
    __pageEvents?: string[];
    __STORYBOOK_ADDONS_CHANNEL__: {
      on: (type: string, listener: () => void) => void;
      emit: (type: string, ...args: unknown[]) => void;
    };
  }
}

/** The iframe the story in `container` shows: with `layer` placement it is not inside the story. */
async function iframeIn(container: Locator): Promise<Locator> {
  const slot = container.locator('[data-preview-frame-slot]');
  await expect(slot).toHaveAttribute('data-frame-id', /.+/, { timeout: FRAMES_TIMEOUT });
  const id = await slot.getAttribute('data-frame-id');
  return container.page().locator(`iframe[id="${id}"]`);
}

const storyOf = (page: Page, name: FrameName): Locator => page.getByTestId(`frame-story-${name}`);
const iframeOf = (page: Page, name: FrameName) => iframeIn(storyOf(page, name));
const toolbarOf = (page: Page, name: FrameName): Locator =>
  page.getByTestId(`frame-toolbar-${name}`);
const panelsOf = (page: Page, name: FrameName): Locator => page.getByTestId(`frame-panels-${name}`);
const tabOf = (page: Page, name: FrameName, title: string): Locator =>
  panelsOf(page, name).getByRole('tab', { name: new RegExp(`^${title}`) });
const doneSteps = (panels: Locator): Locator => panels.locator('[data-testid="icon-done"]');

const mark = (iframe: Locator, value: string) =>
  iframe.evaluate(
    (element, [key, text]) => {
      const { contentDocument } = element as HTMLIFrameElement;
      (contentDocument as unknown as Record<string, string>)[key] = text;
    },
    [MARKER, value]
  );
const readMark = (iframe: Locator) =>
  iframe.evaluate(
    (element, key) =>
      ((element as HTMLIFrameElement).contentDocument as unknown as Record<string, string>)?.[
        key
      ] ?? null,
    MARKER
  );
const renderPhase = (iframe: Locator) =>
  iframe.evaluate(
    (element) =>
      (
        (element as HTMLIFrameElement).contentWindow as unknown as {
          __STORYBOOK_PREVIEW__?: { currentRender?: { phase?: string } };
        }
      ).__STORYBOOK_PREVIEW__?.currentRender?.phase
  );
const rootHtml = (frame: FrameLocator) => frame.locator('#storybook-root').innerHTML();

async function recordPageEvents(page: Page) {
  await page.addInitScript((types) => {
    if (window !== window.top) {
      return;
    }
    window.__pageEvents = [];
    const timer = setInterval(() => {
      const channel = window.__STORYBOOK_ADDONS_CHANNEL__;
      if (!channel) {
        return;
      }
      clearInterval(timer);
      types.forEach((type) => channel.on(type, () => window.__pageEvents?.push(type)));
    }, 5);
  }, PAGE_EVENTS);
}

const pageEvents = (page: Page) => page.evaluate(() => window.__pageEvents);

/** Without `moveBefore` the canvas cannot take the document of a frame, and boots its own. */
const canMoveFrames = (page: Page) => page.evaluate(() => 'moveBefore' in Element.prototype);
/** The mark the canvas shows once it opened a frame marked with `value`. */
const markInCanvas = async (page: Page, value: string) =>
  (await canMoveFrames(page)) ? value : null;

/**
 * Whether `focus()` in a frame focuses the element while an element of the page has the focus.
 * Firefox 142 focuses only the frame, so a play replayed from a panel of the page types nothing.
 */
const canFocusIntoFrame = (page: Page) =>
  page.evaluate(async () => {
    const button = document.createElement('button');
    const frame = document.createElement('iframe');
    frame.srcdoc = '<input>';
    const loaded = new Promise((resolve) =>
      frame.addEventListener('load', resolve, { once: true })
    );
    document.body.append(button, frame);
    await loaded;
    button.focus();
    const input = frame.contentDocument?.querySelector('input');
    input?.focus();
    const isFocused = !!input && frame.contentDocument?.activeElement === input;
    button.remove();
    frame.remove();
    return isFocused;
  });

/** Opens the demo page and waits until the three frames rendered to their end and both plays ended. */
async function openDemo(page: Page) {
  await recordPageEvents(page);
  await page.goto(`${storybookUrl}${DEMO_PATH}`);
  const names = ['A', 'B', 'C'] as const;
  const iframe = {} as Record<FrameName, Locator>;
  const frame = {} as Record<FrameName, FrameLocator>;
  for (const name of names) {
    iframe[name] = await iframeOf(page, name);
    frame[name] = iframe[name].contentFrame();
  }
  await expect(frame.C.getByRole('button', { name: 'Button' })).toBeVisible({
    timeout: FRAMES_TIMEOUT,
  });
  for (const name of ['A', 'B'] as const) {
    await expect(frame[name].getByTestId('value')).toHaveValue('final value', {
      timeout: FRAMES_TIMEOUT,
    });
    await expect(tabOf(page, name, 'Interactions')).toContainText('3', {
      timeout: FRAMES_TIMEOUT,
    });
  }
  // The steps show done before the render ends, and the canvas takes only a frame whose render ended.
  for (const name of names) {
    await expect
      .poll(() => renderPhase(iframe[name]), { timeout: FRAMES_TIMEOUT })
      .toBe('finished');
  }
  await expect(pageEvents(page)).resolves.toStrictEqual([]);
  return { iframe, frame };
}

async function press(panels: Locator, control: string) {
  const button = panels.getByRole('button', { name: control }).first();
  await expect(button).not.toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 });
  await button.click();
}

const execFileAsync = promisify(execFile);

async function createReview(storyIds: string[]) {
  const input = JSON.stringify({
    title: 'Preview instances e2e',
    description: 'Thumbnails for the preview instances spec.',
    collections: [{ title: 'Stories', rationale: 'A plain story and a play story.', storyIds }],
    changedFiles: [],
  });
  await execFileAsync(
    process.execPath,
    [
      join(process.cwd(), 'core/dist/bin/dispatcher.js'),
      'tools',
      '--port',
      new URL(storybookUrl).port,
      'review',
      'create',
      '--input',
      input,
    ],
    { env: { ...process.env, STORYBOOK_DISABLE_TELEMETRY: '1' }, timeout: 60_000 }
  );
}

test.describe('preview instances', () => {
  test.skip(!runsAgainstDevServer, 'The demo page is only registered by a dev server.');
  // Every test boots a page of preview frames.
  test.describe.configure({ timeout: 120_000 });

  test('Controls of a frame change that frame only', async ({ page }) => {
    const { frame, iframe } = await openDemo(page);
    const before = { A: await rootHtml(frame.A), B: await rootHtml(frame.B) };
    await mark(iframe.C, 'C');

    await expect(panelsOf(page, 'A').getByText('This story has no controls')).toBeVisible();
    const label = panelsOf(page, 'C').locator('#control-label');
    await expect(label).toHaveValue('Button', { timeout: PREVIEW_STORY_TIMEOUT });
    await label.fill('Edited in C');

    await expect(frame.C.getByRole('button')).toHaveText('Edited in C');
    expect(await readMark(iframe.C)).toBe('C');
    expect(await rootHtml(frame.A)).toBe(before.A);
    expect(await rootHtml(frame.B)).toBe(before.B);
    // Another frame of the same story on the page keeps its own args.
    const other = page.getByTestId('pooled-first');
    await other.scrollIntoViewIfNeeded();
    const otherFrame = (await iframeIn(other)).contentFrame();
    await expect(otherFrame.getByRole('button')).toHaveText('First holder', {
      timeout: FRAMES_TIMEOUT,
    });
    await expect(frame.C.getByRole('button')).toHaveText('Edited in C');
    await expect(panelsOf(page, 'C').getByText('Update story')).toHaveCount(0);
    expect(page.url()).not.toContain('args=');
    expect(await pageEvents(page)).toStrictEqual([]);

    await panelsOf(page, 'C').getByRole('button', { name: 'Reset controls' }).click();
    await expect(frame.C.getByRole('button')).toHaveText('Button');
    expect(await readMark(iframe.C)).toBe('C');
    expect(await pageEvents(page)).toStrictEqual([]);
  });

  test('stepping through the play of a frame leaves the other frame finished', async ({ page }) => {
    const { frame, iframe } = await openDemo(page);
    const a = panelsOf(page, 'A');
    const b = panelsOf(page, 'B');
    const valueOf = (name: FrameName) => frame[name].getByTestId('value');
    await tabOf(page, 'A', 'Interactions').click();
    await tabOf(page, 'B', 'Interactions').click();
    await expect(tabOf(page, 'A', 'Interactions')).toContainText('3');
    await mark(iframe.B, 'B');

    await press(a, 'Go to start');
    await expect(doneSteps(a)).toHaveCount(0);
    await expect(valueOf('A')).toHaveValue('');
    await press(a, 'Go forward');
    await expect(doneSteps(a)).toHaveCount(1);
    await press(a, 'Go forward');
    await expect(doneSteps(a)).toHaveCount(2);
    await expect(valueOf('A')).toHaveValue('');
    await press(a, 'Go back');
    await expect(doneSteps(a)).toHaveCount(1);

    // B played to the end and stays there while A is paused.
    await expect(doneSteps(b)).toHaveCount(3);
    await expect(valueOf('B')).toHaveValue('final value');
    await expect(tabOf(page, 'B', 'Interactions')).toContainText('3');
    expect(await readMark(iframe.B)).toBe('B');
    await expect(doneSteps(panelsOf(page, 'C'))).toHaveCount(0);

    await press(a, 'Go to end');
    await expect(doneSteps(a)).toHaveCount(3);
    await expect(doneSteps(b)).toHaveCount(3);
    expect(await readMark(iframe.B)).toBe('B');
    expect(await pageEvents(page)).toStrictEqual([]);
  });

  test('a step replayed from the Interactions panel of a frame types into that frame', async ({
    page,
  }) => {
    const { frame } = await openDemo(page);
    // The click on a step control leaves the focus of the page on that control.
    test.skip(
      !(await canFocusIntoFrame(page)),
      'needs focus() in a frame to focus its element while the page holds the focus'
    );
    const a = panelsOf(page, 'A');
    const value = frame.A.getByTestId('value');
    await tabOf(page, 'A', 'Interactions').click();

    await press(a, 'Go to start');
    await expect(value).toHaveValue('');
    await press(a, 'Go forward');
    await expect(value).toHaveValue('initial value');
    await press(a, 'Go forward');
    await expect(value).toHaveValue('');
    await press(a, 'Go back');
    await expect(value).toHaveValue('initial value');
    await press(a, 'Go to end');
    await expect(value).toHaveValue('final value');
  });

  test('the Interactions panel of a frame opened after its play lists the whole play', async ({
    page,
  }) => {
    await openDemo(page);
    const a = panelsOf(page, 'A');
    await expect(doneSteps(a)).toHaveCount(0);

    await tabOf(page, 'A', 'Interactions').click();

    await expect(doneSteps(a)).toHaveCount(3);
    await expect(a.getByRole('img', { name: /Story status/ })).toHaveText('Pass');
    await expect(a.getByRole('button', { name: 'Go to start' })).not.toHaveAttribute(
      'aria-disabled',
      'true'
    );
    expect(await pageEvents(page)).toStrictEqual([]);
  });

  test('the toolbar of a frame sets the globals of that frame only', async ({ page }) => {
    const { frame, iframe } = await openDemo(page);
    const themeOf = (name: FrameName) =>
      toolbarOf(page, name).locator('[aria-label^="Global theme"]');
    const sidesOf = (name: FrameName) => frame[name].locator('[data-side="right"]');
    const outlineOf = (name: FrameName) => frame[name].locator('#addon-outline');
    const outlineSwitch = (name: FrameName) =>
      toolbarOf(page, name).getByRole('switch', { name: 'Outline tool' });
    await mark(iframe.C, 'C');
    await expect(themeOf('C')).toContainText('light');
    // The play story sets the theme itself, so its frames cannot choose one.
    await expect(themeOf('A')).toBeDisabled();

    await themeOf('C').click();
    await page.getByRole('listbox').getByRole('option', { name: 'side by side' }).click();
    await expect(sidesOf('C')).toHaveCount(1);
    await expect(themeOf('C')).toContainText('side by side');
    expect(await readMark(iframe.C)).toBe('C');
    await expect(sidesOf('A')).toHaveCount(0);
    await expect(sidesOf('B')).toHaveCount(0);
    await expect(themeOf('B')).toContainText('light');

    await outlineSwitch('A').click();
    await expect(outlineOf('A')).toHaveCount(1);
    await expect(outlineSwitch('A')).toHaveAttribute('aria-checked', 'true');
    await expect(outlineOf('B')).toHaveCount(0);
    await expect(outlineOf('C')).toHaveCount(0);
    await expect(outlineSwitch('B')).toHaveAttribute('aria-checked', 'false');
    await expect(outlineSwitch('C')).toHaveAttribute('aria-checked', 'false');
    expect(page.url()).not.toContain('globals=');
    expect(await pageEvents(page)).toStrictEqual([]);

    // The canvas and the toolbar of the page have the globals they had.
    await page.evaluate(
      (path) => window.__STORYBOOK_ADDONS_CHANNEL__.emit('navigateUrl', `?path=${path}`, {}),
      '/story/example-button--secondary'
    );
    await waitForPreviewReady(page);
    const canvas = page.frameLocator(CANVAS);
    await expect(canvas.getByRole('button', { name: 'Button' })).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    const pageToolbar = page.getByTestId('sb-preview-toolbar');
    await expect(pageToolbar.locator('[aria-label^="Global theme"]')).toContainText('light');
    await expect(pageToolbar.getByRole('switch', { name: 'Outline tool' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
    await expect(canvas.locator('[data-side="right"]')).toHaveCount(0);
    await expect(canvas.locator('#addon-outline')).toHaveCount(0);
    expect(page.url()).not.toContain('globals=');
  });

  test('an action in a frame is logged in the Actions panel of that frame only', async ({
    page,
  }) => {
    const { frame } = await openDemo(page);
    const logOf = (name: FrameName, action: string) =>
      panelsOf(page, name).getByRole('treeitem', { name: new RegExp(`${action}:`) });
    for (const name of ['A', 'B', 'C'] as const) {
      await tabOf(page, name, 'Actions').click();
    }

    await frame.C.getByRole('button').click();
    await expect(logOf('C', 'onClick')).toHaveCount(1);
    await expect(tabOf(page, 'C', 'Actions')).toHaveText(/Actions\s*1/);

    await frame.A.getByRole('button', { name: 'Submit' }).click();
    await expect(logOf('A', 'onSuccess')).toHaveCount(1);
    await expect(tabOf(page, 'A', 'Actions')).toHaveText(/Actions\s*1/);

    await expect(logOf('A', 'onClick')).toHaveCount(0);
    await expect(logOf('C', 'onSuccess')).toHaveCount(0);
    await expect(logOf('B', 'onClick')).toHaveCount(0);
    await expect(logOf('B', 'onSuccess')).toHaveCount(0);
    await expect(tabOf(page, 'B', 'Actions')).toHaveText(/Actions\s*$/);
    expect(await pageEvents(page)).toStrictEqual([]);

    await panelsOf(page, 'C').getByRole('button', { name: 'Clear' }).click();
    await expect(logOf('C', 'onClick')).toHaveCount(0);
    await expect(logOf('A', 'onSuccess')).toHaveCount(1);
  });

  test('open in canvas gives the canvas the document of the frame, with its args', async ({
    page,
  }) => {
    const { frame, iframe } = await openDemo(page);
    const label = panelsOf(page, 'C').locator('#control-label');
    await expect(label).toHaveValue('Button', { timeout: PREVIEW_STORY_TIMEOUT });
    await label.fill('Edited in C');
    await expect(frame.C.getByRole('button')).toHaveText('Edited in C');
    // The canvas takes the frame itself only once the render of the edit ended.
    await expect.poll(() => renderPhase(iframe.C)).toBe('finished');
    await mark(iframe.C, 'C');
    const takesDocument = await canMoveFrames(page);
    const expectedMark = await markInCanvas(page, 'C');

    const boots: string[] = [];
    page.on('request', (request) => {
      if (request.isNavigationRequest() && request.url().includes(`id=${BUTTON_STORY_ID}`)) {
        boots.push(request.url());
      }
    });
    await storyOf(page, 'C').getByRole('button', { name: 'Open in canvas' }).click();

    await expect(page).toHaveURL(new RegExp(`path=/story/${BUTTON_STORY_ID}`));
    await waitForPreviewReady(page);
    await expect(page.frameLocator(CANVAS).getByRole('button')).toHaveText('Edited in C');
    expect(await readMark(page.locator(CANVAS))).toBe(expectedMark);
    expect(boots.length === 0).toBe(takesDocument);
    const bootsBefore = boots.length;
    expect(page.url()).toMatch(EDITED_ARGS_PARAM);

    // The panels of the page show what the frame had, and act on the canvas from here on.
    const pageLabel = page.locator('#storybook-panel-root #control-label');
    await expect(pageLabel).toHaveValue('Edited in C', { timeout: PREVIEW_STORY_TIMEOUT });
    await pageLabel.fill('Edited on the page');
    await expect(page.frameLocator(CANVAS).getByRole('button')).toHaveText('Edited on the page');
    expect(await readMark(page.locator(CANVAS))).toBe(expectedMark);
    expect(boots).toHaveLength(bootsBefore);
  });

  test('open in canvas right after an edit, while the frame still renders it, keeps the edit', async ({
    page,
  }) => {
    await openDemo(page);
    const label = panelsOf(page, 'C').locator('#control-label');
    await expect(label).toHaveValue('Button', { timeout: PREVIEW_STORY_TIMEOUT });
    await label.fill('Edited in C');
    await storyOf(page, 'C').getByRole('button', { name: 'Open in canvas' }).click();

    await expect(page).toHaveURL(new RegExp(`path=/story/${BUTTON_STORY_ID}`));
    await waitForPreviewReady(page);
    await expect(page.frameLocator(CANVAS).getByRole('button')).toHaveText('Edited in C', {
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    await expect(page.locator('#storybook-panel-root #control-label')).toHaveValue('Edited in C', {
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    expect(page.url()).toMatch(EDITED_ARGS_PARAM);
  });

  test('open in canvas from a frame that played shows its steps in the Interactions panel of the page', async ({
    page,
  }) => {
    const { iframe } = await openDemo(page);
    await mark(iframe.A, 'A');
    const expectedMark = await markInCanvas(page, 'A');
    await storyOf(page, 'A').getByRole('button', { name: 'Open in canvas' }).click();

    await expect(page).toHaveURL(new RegExp(`path=/story/${STEPS_STORY_ID}`));
    await waitForPreviewReady(page);
    await expect(page.frameLocator(CANVAS).getByTestId('value')).toHaveValue('final value');
    expect(await readMark(page.locator(CANVAS))).toBe(expectedMark);

    const panel = page.locator('#storybook-panel-root');
    await panel.getByRole('tab', { name: /^Interactions/ }).click();
    await expect(doneSteps(panel)).toHaveCount(3);
    await press(panel, 'Rerun');
    await expect(page.frameLocator(CANVAS).getByTestId('value')).toHaveValue('final value');
    await expect(doneSteps(panel)).toHaveCount(3);
    expect(await readMark(page.locator(CANVAS))).toBe(expectedMark);
  });

  test('a story on the canvas has its Controls, toolbar and Interactions', async ({ page }) => {
    await page.goto(`${storybookUrl}/?path=/story/${BUTTON_STORY_ID}`);
    await waitForPreviewReady(page);
    const canvas = page.frameLocator(CANVAS);
    await expect(canvas.getByRole('button', { name: 'Button' })).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    const panel = page.locator('#storybook-panel-root');

    await panel.getByRole('tab', { name: /^Controls/ }).click();
    await panel.locator('#control-label').fill('On the canvas');
    await expect(canvas.getByRole('button')).toHaveText('On the canvas');
    await expect(page).toHaveURL(/args=label:On\+the\+canvas/);

    const theme = page.getByTestId('sb-preview-toolbar').locator('[aria-label^="Global theme"]');
    await theme.click();
    await page.getByRole('listbox').getByRole('option', { name: 'side by side' }).click();
    await expect(canvas.locator('[data-side="right"]')).toHaveCount(1);
    await expect(page).toHaveURL(/globals=sb_theme:side-by-side/);

    await page.goto(`${storybookUrl}/?path=/story/${STEPS_STORY_ID}`);
    await waitForPreviewReady(page);
    await expect(page.frameLocator(CANVAS).getByTestId('value')).toHaveValue('final value', {
      timeout: PREVIEW_STORY_TIMEOUT,
    });
    await panel.getByRole('tab', { name: /^Interactions/ }).click();
    await expect(doneSteps(panel)).toHaveCount(3);
    await press(panel, 'Go to start');
    await expect(doneSteps(panel)).toHaveCount(0);
    await expect(page.frameLocator(CANVAS).getByTestId('value')).toHaveValue('');
    await press(panel, 'Go to end');
    await expect(doneSteps(panel)).toHaveCount(3);
    await expect(page.frameLocator(CANVAS).getByTestId('value')).toHaveValue('final value');
  });

  test('the review page shows its thumbnails and opens a story in the canvas', async ({ page }) => {
    const storyIds = [BUTTON_STORY_ID, STEPS_STORY_ID, 'example-button--secondary'];
    await createReview(storyIds);
    await page.goto(`${storybookUrl}/?path=/review/`);

    const cells = page.getByTestId('review-collection-grid-cell');
    // A server that has a review already holds the new one back until the reviewer takes it.
    const update = page.getByRole('status').getByRole('button', { name: 'Update' });
    await expect(async () => {
      if (await update.isVisible()) {
        await update.click();
      }
      await expect(cells).toHaveCount(storyIds.length);
    }).toPass({ timeout: PREVIEW_STORY_TIMEOUT });
    await expect(cells.locator('iframe')).toHaveCount(storyIds.length, { timeout: FRAMES_TIMEOUT });
    await expect(page.getByTestId('review-preview-loading')).toHaveCount(0, {
      timeout: FRAMES_TIMEOUT,
    });
    await expect(
      cells.first().frameLocator('iframe').getByRole('button', { name: 'Button' })
    ).toBeVisible();
    await expect(page.locator(CANVAS)).toHaveCount(0);

    await cells.first().locator('a').first().click();
    await expect(page).toHaveURL(new RegExp(`path=/story/${BUTTON_STORY_ID}`));
    await waitForPreviewReady(page);
    await expect(page.frameLocator(CANVAS).getByRole('button', { name: 'Button' })).toBeVisible({
      timeout: PREVIEW_STORY_TIMEOUT,
    });
  });
});
