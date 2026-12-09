/* eslint-disable local-rules/no-uncategorized-errors */
import { toId } from 'storybook/internal/csf';

import { type Expect, type Locator, type Page, expect } from '@playwright/test';

import { allTemplates } from '../lib/cli-storybook/src/sandbox-templates.ts';

export class SbPage {
  readonly page: Page;

  readonly expect: Expect;

  constructor(page: Page, expect: Expect) {
    this.page = page;
    this.expect = expect;
  }

  /**
   * The sidebar row of an index entry. Rows carry their entry id and the id of the Storybook they
   * come from as data attributes; each composed Storybook renders its own tree.
   */
  sidebarRow(entryId: string, refId = 'storybook_internal') {
    return this.page.locator(`[data-item-id="${entryId}"][data-ref-id="${refId}"]`);
  }

  /**
   * Scroll the sidebar until the row is rendered, and return its locator. The tree is virtualized,
   * so a row far from the viewport has no DOM node to wait for: the scroll area is walked a
   * viewport at a time until the row mounts, then the row is scrolled to the middle. A row that
   * never mounts (a filtered-out entry, a composed Storybook still loading) is retried until the
   * timeout; the returned locator then resolves to nothing.
   */
  async revealSidebarRow(entryId: string, refId = 'storybook_internal', timeout = 15000) {
    const deadline = Date.now() + timeout;
    do {
      const found = await this.page.evaluate(
        async ([id, ref]) => {
          const selector = `[data-item-id="${id}"][data-ref-id="${ref}"]`;
          const find = () => document.querySelector<HTMLElement>(selector);
          // The virtualizer renders on the scroll event, a frame after the scroll position moves.
          const settle = () =>
            new Promise<void>((resolve) => {
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
            });
          const scroller = document.querySelector<HTMLElement>(
            '[data-testid="sidebar-scroll-area"]'
          );
          let row = find();
          if (!row && scroller) {
            const step = Math.max(scroller.clientHeight, 1);
            for (let top = 0; !row && top <= scroller.scrollHeight; top += step) {
              scroller.scrollTop = top;
              await settle();
              row = find();
            }
          }
          if (!row) {
            return false;
          }
          // Center the row in the band of the scroll area that no overlay covers: the sticky
          // ancestor rows at the top, and the floating bottom widget, whose height the area
          // reserves as bottom padding. A plain block: 'center' lands under a tall widget, and a
          // row under either overlay cannot be hovered or clicked.
          const centerInFreeBand = () => {
            const target = find();
            if (!target) {
              return;
            }
            if (!scroller) {
              target.scrollIntoView({ block: 'center' });
              return;
            }
            const areaTop = scroller.getBoundingClientRect().top;
            const bottomInset = parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
            const stack = document.querySelector('[data-testid="sticky-overlay"]');
            const stackHeight = stack ? stack.getBoundingClientRect().height : 0;
            const rowRect = target.getBoundingClientRect();
            const freeHeight = scroller.clientHeight - stackHeight - bottomInset;
            const wantedTop = areaTop + stackHeight + (freeHeight - rowRect.height) / 2;
            scroller.scrollTop += rowRect.top - wantedTop;
          };
          centerInFreeBand();
          await settle();
          // The sticky stack follows the scroll position, so center once more against it.
          centerInFreeBand();
          await settle();
          // The virtualizer turns pointer events off on its rows while it scrolls and back on
          // shortly after. A hover or click that arrives before that is refused, and Playwright
          // then retries with its own scroll alignments, which move the row under an overlay.
          for (let attempt = 0; attempt < 40; attempt += 1) {
            const target = find();
            if (target && getComputedStyle(target).pointerEvents !== 'none') {
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          return true;
        },
        [entryId, refId]
      );
      if (found) {
        break;
      }
      await this.page.waitForTimeout(250);
    } while (Date.now() < deadline);
    return this.sidebarRow(entryId, refId);
  }

  async openComponent(title: string, hasRoot = true) {
    const parts = title.split('/');
    for (let i = hasRoot ? 1 : 0; i < parts.length; i += 1) {
      const parentId = toId(parts.slice(0, i + 1).join('/'));

      const parentLink = await this.revealSidebarRow(parentId);

      await this.expect(parentLink).toBeVisible();
      if ((await parentLink.getAttribute('aria-expanded')) === 'false') {
        await parentLink.click();
      }
    }
  }

  /** Visit a story via the URL instead of selecting from the sidebar. */
  async deepLinkToStory(baseURL: string, title: string, name: 'docs' | string, testName?: string) {
    const titleId = toId(title);
    const storyId = toId(name);
    const storyLinkId = testName ? `${titleId}--${storyId}:${testName}` : `${titleId}--${storyId}`;
    const viewMode = name === 'docs' ? 'docs' : 'story';
    await this.page.goto(`${baseURL}/?path=/${viewMode}/${storyLinkId}`);

    await this.page.waitForURL((url) => url.search.includes(`path=/${viewMode}/${storyLinkId}`));
    await this.previewRoot();
  }

  /** Visit a story by selecting it from the sidebar. */
  async navigateToStory(
    title: string,
    name: string,
    viewMode?: 'docs' | 'story',
    skipWaitUntilLoaded = false
  ) {
    await this.openComponent(title);

    const titleId = toId(title);
    const storyId = toId(name);
    let storyLink = await this.revealSidebarRow(`${titleId}--${storyId}`);
    await storyLink.waitFor();
    // A story with tests is a branch: its row toggles the tests, and its "Story" child row opens
    // the story.
    const expanded = await storyLink.getAttribute('aria-expanded');
    if (expanded !== null) {
      if (expanded === 'false') {
        await storyLink.click();
      }
      storyLink = await this.revealSidebarRow(`${titleId}--${storyId}--story`);
      await storyLink.waitFor();
    }
    await storyLink.click();

    await this.page.waitForURL((url) =>
      url.search.includes(
        `path=/${viewMode ?? (name === 'docs' ? 'docs' : 'story')}/${titleId}--${storyId}`
      )
    );

    // In mobile mode the sidebar drawer unmounts after navigation, so the element
    // may disappear between the visibility check and the attribute poll.
    try {
      await this.expect(storyLink).toHaveAttribute('data-selected', 'true', { timeout: 1000 });
    } catch {
      // Element unmounted (mobile drawer); navigation already confirmed via waitForURL above.
    }

    await this.previewRoot();

    if (!skipWaitUntilLoaded) {
      await this.waitUntilLoaded();
    }
  }

  async navigateToUnattachedDocs(title: string, name = 'docs') {
    await this.openComponent(title);

    const titleId = toId(title);
    const storyId = toId(name);
    const storyLink = await this.revealSidebarRow(`${titleId}-${storyId}--docs`);
    await storyLink.waitFor();
    await storyLink.click();

    await this.page.waitForURL((url) =>
      url.search.includes(`path=/docs/${titleId}-${storyId}--docs`)
    );

    const selected = storyLink;
    await this.expect(selected).toHaveAttribute('data-selected', 'true');

    await this.waitForStoryLoaded();
  }

  async waitForStoryLoaded() {
    try {
      // wait for the story to be visited
      await this.page.waitForURL((url) => url.search.includes(`path`));

      const root = this.previewRoot();
      // Wait until there is at least one child (a story element) in the preview iframe
      await root.locator(':scope > *').first().waitFor({
        state: 'attached',
        timeout: 10000,
      });
    } catch (error: any) {
      if (error.name === 'TimeoutError') {
        throw new Error(
          'The Storybook iframe did not have children within the specified timeout. Did the story load correctly?'
        );
      }
      throw error;
    }
  }

  async waitUntilLoaded() {
    // make sure we start every test with clean state – to avoid possible flakiness
    await this.page.context().addInitScript(() => {
      const storeState = {
        layout: {
          showToolbar: true,
          navSize: 300,
          bottomPanelHeight: 300,
          rightPanelWidth: 300,
        },
      };
      window.sessionStorage.setItem('@storybook/manager/store', JSON.stringify(storeState));
    }, {});

    // disable all transitions to avoid flakiness
    await this.page.addStyleTag({
      content: `
            *,
            *::before,
            *::after {
              transition: none !important;
            }
          `,
    });
    const root = this.previewRoot();
    const docsLoadingPage = root.locator('.sb-preparing-docs');
    const storyLoadingPage = root.locator('.sb-preparing-story');
    await docsLoadingPage.waitFor({ state: 'hidden' });
    await storyLoadingPage.waitFor({ state: 'hidden' });

    await this.waitForStoryLoaded();
  }

  /**
   * We have stories with modals set to auto-open (e.g. startOpen color control). This helper closes
   * them to free scroll and keyboard focus traps.
   */
  async closeAnyPendingModal() {
    const popover = this.page.locator('[role="dialog"]');
    if (await popover.isVisible()) {
      await this.page.keyboard.press('Escape');
      await this.page.keyboard.press('Escape');
      await popover.waitFor({ state: 'hidden', timeout: 1000 });
    }
  }

  previewIframe() {
    return this.page.frameLocator('#storybook-preview-iframe');
  }

  previewRoot() {
    const preview = this.previewIframe();
    return preview.locator('#storybook-root:visible, #storybook-docs:visible');
  }

  panelContent() {
    return this.page.locator('#storybook-panel-root').getByRole('tabpanel');
  }

  async viewAddonPanel(name: string) {
    const tabs = this.page.locator('[role=tablist] div[role=tab]');
    const tab = tabs.locator(`text=/^${name}/`);
    await tab.click();
  }

  async selectToolbar(toolbarSelector: string, itemSelector?: string) {
    await this.page.locator(toolbarSelector).click();
    if (itemSelector) {
      await this.page.locator(itemSelector).click();
    }
  }

  async expandAllSidebarNodes() {
    await this.page.keyboard.press(
      `${process.platform === 'darwin' ? 'Meta' : 'Control'}+Shift+ArrowDown`
    );
  }

  async openTagsFilter() {
    const tagFiltersButton = this.page
      .locator('[aria-label*="active tag filter"]')
      .or(this.page.locator('[aria-label="Tag filters"]'));
    // FIXME: we might want to strengthen this locator with an aria-label or testid on the dialog.
    const tooltip = this.page.locator('[role="dialog"]');
    const isTooltipVisible = await tooltip.isVisible();

    if (!isTooltipVisible) {
      await tagFiltersButton.click();
      await this.expect(tooltip).toBeVisible();
    }

    return tooltip;
  }

  async clearTagsFilter() {
    const tooltip = await this.openTagsFilter();
    await this.expect(tooltip.locator('#deselect-all')).toBeVisible();
    await tooltip.locator('#deselect-all').click();
    return tooltip;
  }

  async toggleTagFilter(tag: string, toggleExclusion?: boolean) {
    await this.openTagsFilter();

    if (toggleExclusion) {
      await this.page
        .getByRole('listitem')
        .filter({ has: this.page.getByLabel(new RegExp(`tag filter: ${tag}`)) })
        .hover();
      await this.page.getByLabel(new RegExp(`(Exclude|Include) tag: ${tag}`)).click();
    } else {
      await this.page.getByLabel(new RegExp(`tag filter: ${tag}`)).click();
    }
  }

  async toggleStoryTypeFilter(
    type: 'Documentation' | 'Play' | 'Testing',
    toggleExclusion?: boolean
  ) {
    await this.openTagsFilter();

    if (toggleExclusion) {
      await this.page
        .getByRole('listitem')
        .filter({ has: this.page.getByLabel(new RegExp(`built-in filter: ${type}`)) })
        .hover();
      await this.page.getByLabel(new RegExp(`(Exclude|Include) built-in: ${type}`, 'i')).click();
    } else {
      await this.page.getByLabel(new RegExp(`built-in filter: ${type}`)).click();
    }
  }

  getCanvasBodyElement() {
    return this.previewIframe().locator('body');
  }

  // utility to try and decrease flake
  async retryTimes(
    fn: () => Promise<void>,
    options?: {
      retries?: number;
      delay?: number;
    }
  ): Promise<void> {
    let attempts = 0;
    const { retries = 3, delay = 0 } = options || {};
    while (attempts < retries) {
      try {
        await fn();
        return;
      } catch (error) {
        attempts++;
        if (attempts === retries) {
          throw error;
        }
        await new Promise<void>((resolve) => setTimeout(resolve, delay));
      }
    }
  }
}

const templateName: keyof typeof allTemplates = process.env.STORYBOOK_TEMPLATE_NAME || ('' as any);

const templates = allTemplates;

export const isReactSandbox = (templateName: string) =>
  templates[templateName as keyof typeof templates]?.expected.renderer === '@storybook/react';

export const hasVitestIntegration =
  !templates[templateName]?.skipTasks?.includes('vitest-integration');

export const checkTemplate = (
  templateName: string,
  predicate: (template: (typeof templates)[keyof typeof templates]) => boolean
) => {
  return (
    templates[templateName as keyof typeof templates] &&
    predicate(templates[templateName as keyof typeof templates])
  );
};

export const hasOnboardingFeature = (templateName: string) =>
  ['@storybook/react', '@storybook/vue3', '@storybook/angular'].includes(
    templates[templateName as keyof typeof templates]?.expected.renderer
  );

/**
 * Drops the snippets the preview sends the manager, from the next page load on, so a story page
 * shows only the code the manager fills itself.
 */
export async function dropPreviewSnippets(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (window !== window.top) {
      return;
    }
    const addEventListener = window.addEventListener.bind(window);
    window.addEventListener = ((type: string, listener: EventListener, options?: unknown) =>
      addEventListener(
        type,
        type === 'message'
          ? (event: Event) => {
              const { data } = event as MessageEvent;
              if (!(typeof data === 'string' && data.includes('storybook/docs/snippet-rendered'))) {
                listener(event);
              }
            }
          : listener,
        options as AddEventListenerOptions
      )) as typeof window.addEventListener;
  });
}

// The editor of a story's `code`, which takes the place of the code once someone clicks in it.
export async function editorOf(code: Locator, timeout = 30_000): Promise<Locator> {
  const editor = code.locator('.cm-content');
  await expect(code.locator('pre[tabindex], .cm-content')).toBeVisible({ timeout });
  if ((await editor.count()) === 0) {
    await code.locator('pre[tabindex]').click();
  }
  await expect(editor).toHaveAttribute('contenteditable', 'true', { timeout });
  return editor;
}
