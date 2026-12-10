import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import process from 'process';

import {
  PREVIEW_STORY_TIMEOUT,
  dropPreviewSnippets,
  editorOf,
  waitForPreviewReady,
} from './helpers.ts';

const storybookUrl = process.env.STORYBOOK_URL || 'http://localhost:6006';
const runsAgainstDevServer = !['build', 'static'].includes(process.env.STORYBOOK_TYPE || 'dev');
const STATIC_LOAD_TIMEOUT = 20_000;

const codeDir = process.cwd();
const codePanelStoryPath = join(
  codeDir,
  'addons/docs/template/stories/codePanel/index.stories.tsx'
);

// The id of the Default export of the `codePanel` template stories.
const storyPath = '/story/addons-docs-codepanel--default';
const withoutTransformStoryPath = '/story/addons-docs-codepanel--without-transform';
const transformStoryPath = '/story/addons-docs-examples-stories-for-the-source-block--transform';
const docsPath = '/docs/addons-docs-codepanel--docs';
const liveSourceDocsPath = '/docs/addons-docs-codepanel--live-source';
const defaultStoryBlockId = 'story--addons-docs-codepanel--default';
const primaryStoryBlockId = `${defaultStoryBlockId}--primary`;
const componentId = 'addons-docs-codepanel';
const storyDocsStaticPath = `/services/core/story-docs/${componentId}.json`;

const E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE = 'e2eStoryDocsBefore';
const E2E_STORY_DOCS_HOT_UPDATE_LABEL_AFTER = 'e2eStoryDocsAfter';

const defaultArgsLine = `  args: { label: '${E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE}' }`;
const hotUpdateArgsLine = `  args: { label: '${E2E_STORY_DOCS_HOT_UPDATE_LABEL_AFTER}' }`;

let originalCodePanelStorySource: string | undefined;

async function restoreFile(path: string, contents: string) {
  if ((await readFile(path, 'utf8')) !== contents) {
    await writeFile(path, contents, 'utf8');
  }
}

function previewFrame(page: Page) {
  return page.frameLocator('#storybook-preview-iframe');
}

async function expectDocgenServer(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Boolean(
            (
              globalThis as {
                FEATURES?: { docgenServer?: boolean };
              }
            ).FEATURES?.docgenServer
          )
        ),
      { timeout: PREVIEW_STORY_TIMEOUT }
    )
    .toBe(true);
}

// The story's code, which stands in the Controls panel above its controls.
function storyCode(page: Page) {
  return page.getByRole('tabpanel', { name: 'Controls' }).getByTestId('story-code');
}

async function expectStoryCodeToContainLabel(
  page: Page,
  label: string,
  timeout = PREVIEW_STORY_TIMEOUT
) {
  await expect(storyCode(page)).toContainText(label, { timeout });
}

function defaultStoryPreviewLocator(page: Page) {
  const frame = previewFrame(page);
  return frame
    .locator('.sbdocs-preview')
    .filter({
      has: frame.locator(`#${defaultStoryBlockId}, #${primaryStoryBlockId}`),
    })
    .first();
}

async function autodocsDefaultSourceLocator(page: Page) {
  const preview = defaultStoryPreviewLocator(page);
  await expect(preview).toBeVisible({ timeout: PREVIEW_STORY_TIMEOUT });
  return preview.getByTestId('story-code');
}

async function expectAutodocsDefaultSourceToContainLabel(
  page: Page,
  label: string,
  timeout = PREVIEW_STORY_TIMEOUT
) {
  await expect(await autodocsDefaultSourceLocator(page)).toContainText(label, { timeout });
}

async function expectAutodocsDefaultSourceNotToContainLabel(page: Page, label: string) {
  await expect(await autodocsDefaultSourceLocator(page)).not.toContainText(label);
}

async function expectPreviewButtonLabel(page: Page, label: string) {
  await expect(previewFrame(page).getByRole('button', { name: label })).toBeVisible({
    timeout: PREVIEW_STORY_TIMEOUT,
  });
}

async function gotoCodePanelStory(page: Page) {
  await page.goto(`${storybookUrl}/?path=${storyPath}`);
  await expectDocgenServer(page);
  await waitForPreviewReady(page);
  await expect(
    previewFrame(page)
      .getByRole('button', { name: E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE })
      .or(previewFrame(page).getByRole('button', { name: E2E_STORY_DOCS_HOT_UPDATE_LABEL_AFTER }))
  ).toBeVisible({ timeout: PREVIEW_STORY_TIMEOUT });
}

async function gotoStory(page: Page, path: string) {
  await page.goto(`${storybookUrl}/?path=${path}`);
  await expectDocgenServer(page);
  await waitForPreviewReady(page);
}

async function gotoAutodocsPage(page: Page) {
  await page.goto(`${storybookUrl}/?path=${docsPath}`);
  await expectDocgenServer(page);
  await waitForPreviewReady(page);
}

test.describe('story-docs open service', () => {
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(90_000);

  test.describe('hot updates', () => {
    test.beforeAll(async () => {
      test.skip(
        !runsAgainstDevServer,
        'Story-docs hot updates require the dev server file watcher.'
      );

      originalCodePanelStorySource = await readFile(codePanelStoryPath, 'utf8');
    });

    test.afterEach(async () => {
      if (originalCodePanelStorySource) {
        await restoreFile(codePanelStoryPath, originalCodePanelStorySource);
      }
    });

    test('updates the code of the story page and the docs page when story args change without navigation', async ({
      page,
    }) => {
      await restoreFile(codePanelStoryPath, originalCodePanelStorySource!);
      expect(originalCodePanelStorySource).toContain(defaultArgsLine);

      await gotoAutodocsPage(page);
      await expectAutodocsDefaultSourceToContainLabel(page, E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE);

      await gotoCodePanelStory(page);
      await expectStoryCodeToContainLabel(page, E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE);

      await gotoAutodocsPage(page);

      const current = await readFile(codePanelStoryPath, 'utf8');
      await writeFile(
        codePanelStoryPath,
        current.replace(defaultArgsLine, hotUpdateArgsLine),
        'utf8'
      );

      await expectAutodocsDefaultSourceToContainLabel(page, E2E_STORY_DOCS_HOT_UPDATE_LABEL_AFTER);
      await expectAutodocsDefaultSourceNotToContainLabel(
        page,
        E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE
      );

      await gotoCodePanelStory(page);
      await expectPreviewButtonLabel(page, E2E_STORY_DOCS_HOT_UPDATE_LABEL_AFTER);
      await expectStoryCodeToContainLabel(page, E2E_STORY_DOCS_HOT_UPDATE_LABEL_AFTER);
      await expect(storyCode(page)).not.toContainText(E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE);
    });
  });

  // Runs against the dev server and the static build: once the args change, the preview fills the
  // snippet template with them.
  test.describe('live snippets', () => {
    const LIVE_LABEL = 'e2eLiveSnippet';

    test('the code of a story page is only how the story is drawn, above its controls', async ({
      page,
    }) => {
      await gotoCodePanelStory(page);
      await expectStoryCodeToContainLabel(page, E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE);

      // One element, with no import before it and no declaration around it.
      await expect(storyCode(page)).toHaveText(/^<[\w.]+ label="e2eStoryDocsBefore" \/>$/);
      await editorOf(storyCode(page));
      await expect(storyCode(page).locator('.cm-gutters')).toHaveCount(0);
    });

    test('the code of a story page follows the controls', async ({ page }) => {
      await gotoCodePanelStory(page);
      await expectStoryCodeToContainLabel(page, E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE);
      // The templates come with the story docs, so changing the args loads nothing again.
      const storyDocsRequests: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/services/core/story-docs/')) {
          storyDocsRequests.push(new URL(request.url()).pathname);
        }
      });

      const label = page.locator('#storybook-panel-root textarea[name=label]');
      await label.fill(`${LIVE_LABEL}First`);
      await expectPreviewButtonLabel(page, `${LIVE_LABEL}First`);
      await label.fill(LIVE_LABEL);
      await expectPreviewButtonLabel(page, LIVE_LABEL);

      await expectStoryCodeToContainLabel(page, LIVE_LABEL);
      await expect(storyCode(page)).not.toContainText(E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE);
      expect(storyDocsRequests).toStrictEqual([]);
    });

    test('the code under a story of a docs page is always open, and follows the controls', async ({
      page,
    }) => {
      await gotoAutodocsPage(page);
      await expectAutodocsDefaultSourceToContainLabel(page, E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE);

      await previewFrame(page).locator('textarea[name=label]').fill(LIVE_LABEL);
      const source = await autodocsDefaultSourceLocator(page);
      await expect(source).toContainText(LIVE_LABEL);
      await expect(source).not.toContainText(E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE);
    });

    // Only the preview can run a `transform`, so the manager fills the snippet of a story without
    // one itself.
    test('the code of a story page follows the controls without the snippet the preview sends', async ({
      page,
    }) => {
      await dropPreviewSnippets(page);
      await gotoStory(page, withoutTransformStoryPath);

      await page.locator('#storybook-panel-root textarea[name=label]').fill(LIVE_LABEL);
      await expectPreviewButtonLabel(page, LIVE_LABEL);

      await expectStoryCodeToContainLabel(page, LIVE_LABEL);
    });

    // The manager cannot run a `transform`, so the story page shows the preview's snippet.
    test('the code of a story page is the snippet a story transforms', async ({ page }) => {
      await gotoStory(page, transformStoryPath);
      await page.locator('#storybook-panel-root textarea[name=something]').fill(LIVE_LABEL);

      await expectStoryCodeToContainLabel(page, LIVE_LABEL);
      await expect(storyCode(page)).toContainText(
        'this comment has been added via parameters.docs.source.transform!'
      );
    });

    // The snippet of the preview takes the place of the service's markup when it comes. Without
    // it, the code of a story with a `transform` is the markup before the `transform`.
    test('the code of a story with a transform does not wait for the snippet the preview sends', async ({
      page,
    }) => {
      await dropPreviewSnippets(page);
      await gotoStory(page, transformStoryPath);

      await expect(storyCode(page)).toContainText('something="else"', {
        timeout: PREVIEW_STORY_TIMEOUT,
      });
      await expect(storyCode(page)).not.toContainText('this comment has been added');
    });

    // A loader that throws ends the render before any hook of the preview runs.
    test('the code of a story that fails to render is on its docs page and its story page', async ({
      page,
    }) => {
      const markup = /^<[\w.]+ label="Click Me!" \/>$/;

      await gotoStory(page, '/docs/addons-docs-docspage-error--docs');
      const loaderError = previewFrame(page)
        .locator('.sbdocs-preview')
        .filter({
          has: previewFrame(page).locator('#story--addons-docs-docspage-error--loader-error'),
        });
      await expect(loaderError.getByTestId('story-code')).toHaveText(markup, {
        timeout: PREVIEW_STORY_TIMEOUT,
      });

      await gotoStory(page, '/story/addons-docs-docspage-error--loader-error');
      await expect(storyCode(page)).toHaveText(markup, { timeout: PREVIEW_STORY_TIMEOUT });
    });

    test.describe('args no snippet can show', () => {
      const storyPath = '/story/addons-docs-examples-live-snippet-args--primary';
      const staticSnippet = 'tags={new Set(["apple", "pear"])}';

      for (const [button, arg] of [
        ['Add a tag', 'tags'],
        ['Change onSelect', 'onSelect'],
      ]) {
        test(`the story page keeps the static snippet for ${arg}, read-only`, async ({ page }) => {
          await gotoStory(page, storyPath);
          const panel = storyCode(page);
          await expect(panel).toContainText(staticSnippet, { timeout: PREVIEW_STORY_TIMEOUT });

          await previewFrame(page).getByRole('button', { name: button }).click();

          await expect(panel.getByRole('textbox')).toHaveAttribute('aria-readonly', 'true');
          await expect(panel).toContainText(staticSnippet);
        });
      }

      test('autodocs keeps the static snippet for a Set, read-only', async ({ page }) => {
        await gotoStory(page, '/docs/addons-docs-examples-live-snippet-args--docs');
        // The primary story comes first on the page.
        const docs = previewFrame(page);
        const source = docs.getByTestId('story-code').first();
        await expect(source).toContainText(staticSnippet, { timeout: PREVIEW_STORY_TIMEOUT });

        await docs.getByRole('button', { name: 'Add a tag' }).first().click();

        await expect(source.getByRole('textbox')).toHaveAttribute('aria-readonly', 'true');
        await expect(source).toContainText(staticSnippet);
      });
    });

    test('an MDX Source block follows the controls', async ({ page }) => {
      await page.goto(`${storybookUrl}/?path=${liveSourceDocsPath}`);
      await expectDocgenServer(page);
      await waitForPreviewReady(page);
      const source = previewFrame(page).getByRole('textbox', { name: 'Story code' });
      await expect(source).toContainText(E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE, {
        timeout: PREVIEW_STORY_TIMEOUT,
      });

      await previewFrame(page).locator('textarea[name=label]').fill(LIVE_LABEL);
      await expect(source).toContainText(LIVE_LABEL);
      await expect(source).not.toContainText(E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE);
    });
  });

  // In a static build the editor is a file of its own with a name to tell it by.
  test.describe("the editor of a story's code", () => {
    const EDITOR_FILE = /\/code-mirror-[^/]*\.js/;

    test.beforeEach(() => {
      test.skip(runsAgainstDevServer, 'The dev server serves the editor under other names.');
    });

    test('the code of a docs page is readable, in its colours, without the editor', async ({
      page,
    }) => {
      await page.route(EDITOR_FILE, (route) => route.abort());
      await gotoAutodocsPage(page);

      const code = await autodocsDefaultSourceLocator(page);
      await expect(code).toContainText(E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE, {
        timeout: STATIC_LOAD_TIMEOUT,
      });
      await expect(code.locator('.sb-code-property', { hasText: 'label' })).toBeVisible();
      await code.locator('pre[tabindex]').click();
      await expect(code.locator('.sb-code-property', { hasText: 'label' })).toBeVisible();
      await expect(code.locator('.cm-editor')).toHaveCount(0);
    });

    test('the editor takes the place of the code without changing a colour', async ({ page }) => {
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(EDITOR_FILE, async (route) => {
        await held;
        await route.continue();
      });
      await gotoAutodocsPage(page);
      const code = await autodocsDefaultSourceLocator(page);
      const colours = () =>
        code
          .locator('[class^="sb-code-"]')
          .evaluateAll((tokens) =>
            tokens.map((token) => `${token.textContent}: ${getComputedStyle(token).color}`)
          );
      await expect(code.locator('.sb-code-property', { hasText: 'label' })).toBeVisible({
        timeout: STATIC_LOAD_TIMEOUT,
      });
      const before = await colours();
      const box = await code.boundingBox();

      await code.locator('pre[tabindex]').click();
      release();
      await expect(code.locator('.cm-editor')).toBeVisible();

      expect(await colours()).toStrictEqual(before);
      expect(await code.boundingBox()).toStrictEqual(box);
    });

    test('a docs page without the code of a story does not load the editor', async ({ page }) => {
      const editorRequests: string[] = [];
      page.on('request', (request) => {
        if (EDITOR_FILE.test(request.url())) {
          editorRequests.push(request.url());
        }
      });

      await page.goto(`${storybookUrl}/?path=/docs/brand-typography--docs`);
      await waitForPreviewReady(page);
      await expect(previewFrame(page).locator('.sbdocs-content')).toBeVisible({
        timeout: STATIC_LOAD_TIMEOUT,
      });
      await page.waitForLoadState('load');

      // Its `Source` blocks are shown in the colours of the editor, without it.
      await expect(previewFrame(page).getByTestId('story-code').first()).toBeVisible();
      await expect(previewFrame(page).locator('.cm-editor')).toHaveCount(0);
      expect(editorRequests).toStrictEqual([]);
    });
  });

  // Runs against the dev server and the static build: the preview compiles what is typed itself.
  test.describe("typing in a story's code", () => {
    const withoutTransformBlockId = 'story--addons-docs-codepanel--without-transform';
    const TYPED = '<button>Typed here</button>';

    const typeCode = async (page: Page, code: Locator, typed: string) => {
      const editor = await editorOf(code);
      await editor.click();
      await page.keyboard.press('ControlOrMeta+a');
      // Put in at once, as a paste is: a tag typed key by key closes itself, once the first key
      // has loaded what typing brings.
      await page.keyboard.insertText(typed);
      await expect(editor).toHaveText(typed);
    };
    // Within the tab: loading the page again would drop what was typed.
    const openInSidebar = (page: Page, id: string) =>
      page.locator(`[data-item-id="${id}"]`).click();
    const docsBlock = (page: Page) =>
      previewFrame(page)
        .locator('.sbdocs-preview')
        .filter({ has: previewFrame(page).locator(`#${withoutTransformBlockId}`) });

    test('typed code draws the story on its story page and its docs page, until it is reset', async ({
      page,
    }) => {
      await gotoStory(page, withoutTransformStoryPath);
      await typeCode(page, storyCode(page), TYPED);

      await expectPreviewButtonLabel(page, 'Typed here');
      const panel = page.locator('#storybook-panel-root');
      await expect(panel.locator('thead th:first-of-type code')).toHaveText('<button>');
      await expect(panel.locator('textarea[name=children]')).toHaveValue('Typed here');

      await openInSidebar(page, 'addons-docs-codepanel--docs');
      await expect(docsBlock(page).getByTestId('story-code')).toHaveText(TYPED, {
        timeout: PREVIEW_STORY_TIMEOUT,
      });
      await expect(docsBlock(page).getByRole('button', { name: 'Typed here' })).toBeVisible();

      await typeCode(
        page,
        docsBlock(page).getByTestId('story-code'),
        '<button>Typed again</button>'
      );
      await expect(docsBlock(page).getByRole('button', { name: 'Typed again' })).toBeVisible();

      await openInSidebar(page, 'addons-docs-codepanel--without-transform');
      await expectPreviewButtonLabel(page, 'Typed again');
      await expect(storyCode(page)).toHaveText('<button>Typed again</button>');

      await page.getByRole('button', { name: 'Reset code and controls' }).click();
      await expectPreviewButtonLabel(page, 'Without transform');
      await expect(storyCode(page)).toHaveText(/^<[\w.]+ label="Without transform" \/>$/);
      await expect(panel.locator('textarea[name=label]')).toHaveValue('Without transform');
    });

    test('a control sets the arg until the code is touched, then writes into the code', async ({
      page,
    }) => {
      await gotoStory(page, withoutTransformStoryPath);
      const panel = page.locator('#storybook-panel-root');
      const label = panel.locator('textarea[name=label]');
      await expect(label).toHaveValue('Without transform', { timeout: PREVIEW_STORY_TIMEOUT });
      await expect(panel.locator('thead th').first()).toHaveText('Name');

      await label.fill('Set as arg');

      await expectPreviewButtonLabel(page, 'Set as arg');
      await expect(storyCode(page)).toHaveText(/^<[\w.]+ label="Set as arg" \/>$/);
      await expect.poll(() => page.url()).toContain('args=label:Set');

      // A caret in the code: from then on its controls are of the element it is in.
      await storyCode(page).getByText('label').first().click();
      await expect(storyCode(page).locator('.cm-editor')).toBeVisible();
      await storyCode(page).getByText('label').first().click();
      await expect(panel.locator('thead th:first-of-type code')).toHaveText(/^<[\w.]+>$/);

      await label.fill('Set here');

      await expectPreviewButtonLabel(page, 'Set here');
      await expect(storyCode(page)).toHaveText(/^<[\w.]+ label="Set here" \/>$/);
    });

    test('the controls of a docs page are of an element too, and write into its code', async ({
      page,
    }) => {
      await gotoStory(page, '/docs/components-card--docs');
      const docs = previewFrame(page);
      await expect(docs.locator('thead th:first-of-type code').first()).toHaveText('<Card>', {
        timeout: PREVIEW_STORY_TIMEOUT,
      });

      await docs.locator('label', { hasText: 'rainbow' }).first().click();

      await expect(docs.getByTestId('story-code').first()).toContainText(
        '<Card outlineAnimation="rainbow">'
      );
    });

    test('code that does not compile is said under the code, and the story stays as it was', async ({
      page,
    }) => {
      await gotoStory(page, withoutTransformStoryPath);
      await typeCode(page, storyCode(page), '<button label=');

      await expect(storyCode(page).getByRole('alert')).toHaveText('This does not compile.');
      await expectPreviewButtonLabel(page, 'Without transform');
    });

    test('what was typed is gone after a reload, and is never read from the address', async ({
      page,
    }) => {
      await gotoStory(page, withoutTransformStoryPath);
      await typeCode(page, storyCode(page), TYPED);
      await expectPreviewButtonLabel(page, 'Typed here');
      expect(page.url()).not.toContain('Typed');

      await page.reload();
      await waitForPreviewReady(page);
      await expectPreviewButtonLabel(page, 'Without transform');
      await expect(storyCode(page)).toHaveText(/^<[\w.]+ label="Without transform" \/>$/, {
        timeout: PREVIEW_STORY_TIMEOUT,
      });
    });

    test('the editor offers the components of the story file, their props and their values', async ({
      page,
    }) => {
      await gotoStory(page, '/story/manager-components-textflip--default');
      const editor = await editorOf(storyCode(page));
      const offered = page.locator('.cm-tooltip-autocomplete .cm-completionLabel');
      await editor.click();
      await page.keyboard.press('ControlOrMeta+Home');
      await page.keyboard.press('End');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.type(' var');
      // CodeMirror takes no key for a list in the first moment after it opened.
      const pick = async () => {
        await page.waitForTimeout(150);
        await page.keyboard.press('Enter');
      };
      await expect(offered).toHaveText(['variant'], { timeout: PREVIEW_STORY_TIMEOUT });
      await pick();
      await expect(offered).toHaveText(['ghost', 'outline', 'solid']);
      await pick();
      await expect(editor).toContainText('<Button ariaLabel="Example value" variant="ghost">');

      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.type('<');
      await expect(offered).toHaveText(['Button', 'TextFlip']);
    });

    // Its code is the service's and live, so the page asks the preview, which says it cannot: the
    // story mounts itself.
    test('the code of a story the preview cannot edit is only shown', async ({ page }) => {
      const mountStoryId = 'addons-docs-examples-docspage-with-a-mount-primary-story--with-mount';
      await gotoStory(page, `/story/${mountStoryId}`);
      await expect(storyCode(page)).toBeVisible({ timeout: PREVIEW_STORY_TIMEOUT });
      await expect
        .poll(() =>
          page.evaluate(async (storyId) => {
            const frame = document.getElementById('storybook-preview-iframe') as HTMLIFrameElement;
            const preview = (frame.contentWindow as any).__STORYBOOK_PREVIEW__;
            return (await preview?.storyCode({ storyId }))?.readOnly;
          }, mountStoryId)
        )
        .toBe(true);
      // Long enough for the panel to have heard the same answer.
      await page.waitForTimeout(500);

      await expect(storyCode(page).getByRole('textbox')).toHaveAttribute('aria-readonly', 'true');
    });
  });

  test.describe('the controls of a docs page', () => {
    // Without a user's action the rows of the table drawn first are the rows that stay: a table
    // that grows under the page moves what someone scrolled to.
    for (const [kind, docsPath] of [
      ['a story with args, drawn by its default render', '/docs/example-button--docs'],
      ['a story without args, its code an element', '/docs/components-card--docs'],
    ]) {
      test(`draw their rows once, for ${kind}`, async ({ page }) => {
        await page.addInitScript(() => {
          const record = window as unknown as { firstRows?: string; changedRows: string[] };
          record.changedRows = [];
          const rowsNow = () =>
            [...document.querySelectorAll('table.docblock-argstable tbody tr > :first-child')]
              .map((cell) => cell.textContent?.trim())
              .join('|');
          new MutationObserver(() => {
            const rows = rowsNow();
            if (!rows) {
              return;
            }
            record.firstRows ??= rows;
            if (rows !== record.firstRows && !record.changedRows.includes(rows)) {
              record.changedRows.push(rows);
            }
          }).observe(document, { childList: true, subtree: true, characterData: true });
        });
        await page.goto(`${storybookUrl}/?path=${docsPath}`);
        const docs = previewFrame(page);
        await expect(docs.locator('table.docblock-argstable').first()).toBeVisible({
          timeout: PREVIEW_STORY_TIMEOUT,
        });
        // Long enough for the reader of the code, and the story's code, to have come.
        await page.waitForTimeout(3000);

        const frame = page.frames().find((candidate) => candidate.url().includes('iframe.html'))!;
        const changedRows = await frame.evaluate(
          () => (window as unknown as { changedRows: string[] }).changedRows
        );
        expect(changedRows).toStrictEqual([]);
      });
    }
  });

  test.describe('the controls of a docs page on a phone', () => {
    test.use({ viewport: { width: 360, height: 800 } });

    // A text control is as wide as its column, and nothing of the card scrolls out of it.
    test('stand in their card, the name beside its control', async ({ page }) => {
      await gotoStory(page, '/docs/manager-components-textflip--docs');
      const card = previewFrame(page).locator('.docblock-argstable-card');
      await expect(card.getByRole('textbox').first()).toBeVisible({
        timeout: PREVIEW_STORY_TIMEOUT,
      });
      const overflow = await card.evaluate((element) => element.scrollWidth - element.clientWidth);
      expect(overflow).toBe(0);
    });

    // Every row spans the card, a section's as the rows of its props, and nothing scrolls out of
    // it: an object's tree and its button included.
    for (const docsPath of [
      '/docs/addons-docs-blocks-blocks-controls--docs',
      '/docs/addons-docs-blocks-controls-object--docs',
      '/docs/addons-docs-blocks-controls-date--docs',
    ]) {
      test(`have rows as wide as the card on ${docsPath}`, async ({ page }) => {
        await gotoStory(page, docsPath);
        const rows = previewFrame(page).locator('.docblock-argstable-card tbody tr');
        await expect(rows.first()).toBeVisible({ timeout: PREVIEW_STORY_TIMEOUT });
        const wrong = await previewFrame(page)
          .locator('.docblock-argstable-card')
          .evaluateAll((cards) =>
            cards.flatMap((card) => {
              const table = card.querySelector('table')!;
              const right = table.getBoundingClientRect().right;
              // The table's own rows, not those of a table in a description.
              const short = [...table.querySelectorAll(':scope > thead > tr, :scope > tbody > tr')]
                .filter((row) => {
                  const shown = [...row.children].filter(
                    (cell) => getComputedStyle(cell).visibility !== 'hidden'
                  );
                  const end = Math.max(...shown.map((cell) => cell.getBoundingClientRect().right));
                  return end < right - 1;
                })
                .map((row) => `short: ${row.textContent?.trim().slice(0, 40)}`);
              const scrolls = card.scrollWidth > card.clientWidth ? ['scrolls'] : [];
              // The columns that give way take none of the card's width.
              const wide = [...card.querySelectorAll('thead th')]
                .filter(
                  (head) =>
                    getComputedStyle(head).visibility === 'hidden' &&
                    head.getBoundingClientRect().width > 0
                )
                .map((head) => `wide: ${head.textContent?.trim()}`);
              return [...short, ...scrolls, ...wide];
            })
          );
        expect(wrong).toStrictEqual([]);
      });
    }

    // A section's title is as wide as its band, not the name column it starts in: no word of it
    // breaks across two lines, as "properties" and "HTMLInputElement" would in that column. Where
    // a folded subsection's count does not fit beside its title, it goes under it.
    test('keep each word of a section title on one line', async ({ page }) => {
      await gotoStory(
        page,
        '/story/addons-docs-components-argstable-argstable--sections-on-a-phone'
      );
      const titles = previewFrame(page).locator('tbody > tr[title] > td:first-child');
      await expect(titles).toHaveCount(3, { timeout: PREVIEW_STORY_TIMEOUT });
      const brokenWords = () =>
        titles.evaluateAll((cells) =>
          cells.flatMap((cell) =>
            [...cell.querySelectorAll('span')]
              .flatMap((span) => [...span.childNodes].filter((node) => node instanceof Text))
              .flatMap((node) =>
                [...node.data.matchAll(/\S+/g)]
                  .filter((word) => {
                    const range = document.createRange();
                    range.setStart(node, word.index);
                    range.setEnd(node, word.index + word[0].length);
                    const lines = new Set(
                      [...range.getClientRects()].map(({ top }) => Math.round(top))
                    );
                    return lines.size > 1;
                  })
                  .map(([word]) => word)
              )
          )
        );
      expect(await brokenWords()).toStrictEqual([]);

      await previewFrame(page).getByRole('button', { name: 'Hide 2 items' }).click();
      await expect(previewFrame(page).getByText('2 items', { exact: true })).toBeVisible();
      await previewFrame(page)
        .locator('.docblock-argstable-card')
        .evaluate((card) => {
          card.parentElement!.style.width = '220px';
        });
      expect(await brokenWords()).toStrictEqual([]);
    });
  });

  // A table without a card, as the ArgTypes block's, keeps its sections in its own width: a title
  // box sized by the window, as `100cqi` is where no card is the container, scrolls the page.
  test.describe('a table of sections without a card', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('stays within the page', async ({ page }) => {
      await gotoStory(page, '/docs/addons-docs-blocks-argtypes--docs');
      const sections = previewFrame(page).locator('tbody > tr[title] > td:first-child');
      await expect(sections.first()).toBeVisible({ timeout: PREVIEW_STORY_TIMEOUT });
      const overflow = await previewFrame(page)
        .locator('body')
        .evaluate(() => {
          const root = document.scrollingElement!;
          return root.scrollWidth - root.clientWidth;
        });
      expect(overflow).toBe(0);
    });
  });

  // The table of the element the caret is in changes once when the caret goes to another: its rows
  // stay until those of the next element are read, so nothing under it jumps.
  test.describe('the controls of the element the caret is in', () => {
    type Sample = { rows: number; height: number };
    const startSampling = (target: Page | Frame, selector: string) =>
      target.evaluate((sel) => {
        const record = window as unknown as { samples: Sample[]; sampling: number };
        record.samples = [];
        const tick = () => {
          const table = document.querySelector(sel);
          record.samples.push({
            rows: table ? table.querySelectorAll('tbody tr').length : 0,
            height: table ? Math.round(table.getBoundingClientRect().height) : 0,
          });
          record.sampling = requestAnimationFrame(tick);
        };
        tick();
      }, selector);
    const stopSampling = (target: Page | Frame) =>
      target.evaluate(() => {
        const record = window as unknown as { samples: Sample[]; sampling: number };
        cancelAnimationFrame(record.sampling);
        return record.samples;
      });
    // The first click touches the code, whose controls were the story's args until then; the
    // others go to an element of another component, whose props are asked for, and back.
    const walk = async (page: Page, target: Page | Frame, code: Locator, selector: string) => {
      for (const name of ['Button', 'TextFlip', 'Button', 'TextFlip']) {
        await startSampling(target, selector);
        await code.getByText(name, { exact: true }).first().click();
        await page.waitForTimeout(1500);
        const samples = await stopSampling(target);
        const floor = Math.min(samples[0].height, samples.at(-1)!.height);
        expect(samples.filter((sample) => sample.rows === 0)).toStrictEqual([]);
        expect(samples.filter((sample) => sample.height < floor)).toStrictEqual([]);
      }
      await expect(code.locator('.cm-editor')).toBeVisible();
    };

    test('on a docs page', async ({ page }) => {
      await gotoStory(page, '/docs/manager-components-textflip--docs');
      const docs = previewFrame(page);
      await expect(docs.locator('.docblock-argstable-card tbody tr').first()).toBeVisible({
        timeout: PREVIEW_STORY_TIMEOUT,
      });
      const frame = page.frames().find((candidate) => candidate.url().includes('iframe.html'))!;
      await walk(
        page,
        frame,
        docs.getByTestId('story-code').first(),
        '.docblock-argstable-card table'
      );
    });

    test('in the Controls panel', async ({ page }) => {
      await gotoStory(page, '/story/manager-components-textflip--default');
      const panel = page.locator('#storybook-panel-root');
      await expect(panel.locator('table.docblock-argstable tbody tr').first()).toBeVisible({
        timeout: PREVIEW_STORY_TIMEOUT,
      });
      await walk(page, page, storyCode(page), '#storybook-panel-root table.docblock-argstable');
    });
  });

  test.describe('static build', () => {
    test('serves prebuilt story-docs JSON and renders the code of the story page and the docs page', async ({
      page,
      request,
    }) => {
      test.skip(
        runsAgainstDevServer,
        'Prebuilt story-docs JSON requires a static Storybook build.'
      );

      const response = await request.get(`${storybookUrl}${storyDocsStaticPath}`);
      expect(response.ok()).toBe(true);

      const body = (await response.json()) as {
        components: Record<
          string,
          {
            id: string;
            stories: Record<string, { snippet?: string; markup?: string | unknown[] }>;
          }
        >;
      };

      const payload = body.components[componentId];
      expect(payload?.id).toBe(componentId);

      const defaultStory = Object.values(payload.stories).find((story) =>
        story.snippet?.includes(E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE)
      );
      expect(defaultStory?.snippet).toContain(E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE);
      expect(defaultStory?.markup).toContainEqual({
        kind: 'attr',
        arg: 'label',
        text: ` label="${E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE}"`,
        space: ' ',
      });

      await gotoAutodocsPage(page);
      await expectAutodocsDefaultSourceToContainLabel(
        page,
        E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE,
        STATIC_LOAD_TIMEOUT
      );

      await gotoCodePanelStory(page);
      await expectStoryCodeToContainLabel(
        page,
        E2E_STORY_DOCS_HOT_UPDATE_LABEL_BEFORE,
        STATIC_LOAD_TIMEOUT
      );
    });
  });
});
