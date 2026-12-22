import { type FrameLocator, type Locator, type Page, chromium } from '@playwright/test';

import { Refusal } from './shared.ts';

export type Target = {
  in?: string;
  within?: string;
  role?: string;
  name?: string;
  text?: string;
  label?: string;
  testid?: string;
  selector?: string;
  row?: string;
  exact?: boolean;
  nth?: string;
};

const PREVIEW = '#storybook-preview-iframe';

export async function connect(browserPort: number) {
  const attach = () =>
    chromium.connectOverCDP(`http://127.0.0.1:${browserPort}`, { timeout: 10_000 });
  const browser = await attach().catch(attach);
  const page = browser.contexts()[0].pages()[0];
  page.setDefaultTimeout(5_000);
  page.setDefaultNavigationTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`${error}`));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  return { page, errors, disconnect: () => browser.close() };
}

function scopeOf(page: Page, target: Target): Page | FrameLocator | Locator {
  if (target.in && target.in !== 'manager' && target.in !== 'preview') {
    throw new Refusal(`Unknown --in ${target.in}.`, 'Use --in manager (default) or --in preview.');
  }
  const frame = target.in === 'preview' ? page.frameLocator(PREVIEW) : page;
  return target.within ? frame.locator(target.within) : frame;
}

export const hasTarget = (target: Target) =>
  Boolean(
    target.role ?? target.text ?? target.label ?? target.testid ?? target.selector ?? target.row
  );

export async function locate(page: Page, target: Target): Promise<Locator> {
  const scope = scopeOf(page, target);
  const { exact } = target;
  let locator: Locator;
  if (target.row) {
    await revealSidebarRow(page, target.row);
    locator = page.locator(`[data-item-id="${target.row}"]`);
  } else if (target.role) {
    locator = scope.getByRole(target.role as Parameters<Page['getByRole']>[0], {
      name: target.name,
      exact,
    });
    if (target.text) {
      locator = locator.filter({ hasText: target.text });
    }
  } else if (target.label) {
    locator = scope.getByLabel(target.label, { exact });
  } else if (target.testid) {
    locator = scope.getByTestId(target.testid);
  } else if (target.selector) {
    locator = scope.locator(target.selector);
    if (target.text) {
      locator = locator.filter({ hasText: target.text });
    }
  } else if (target.text) {
    locator = scope.getByText(target.text, { exact });
  } else {
    throw new Refusal(
      'No target given.',
      'Add --role with --name, or --row, --label, --text, --testid or --selector.'
    );
  }
  return target.nth === undefined ? locator : locator.nth(Number(target.nth));
}

/** The sidebar tree is virtualized: a row far from the viewport is not in the DOM until it is scrolled to. */
async function revealSidebarRow(page: Page, entryId: string) {
  const area = page.getByTestId('sidebar-scroll-area');
  const row = page.locator(`[data-item-id="${entryId}"]`);
  if ((await row.count()) === 0 && (await area.count()) === 1) {
    const { height, total } = await area.evaluate((element) => ({
      height: Math.max(element.clientHeight, 1),
      total: element.scrollHeight,
    }));
    for (let top = 0; top <= total && (await row.count()) === 0; top += height / 2) {
      await area.evaluate((element, scrollTop) => {
        element.scrollTop = scrollTop;
        return new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
      }, top);
    }
  }
  if ((await row.count()) > 0) {
    await row.first().evaluate((element) => element.scrollIntoView({ block: 'center' }));
  }
}

export async function snapshot(page: Page, target: Target) {
  const scope = scopeOf(page, target);
  const root = target.within ? (scope as Locator) : scope.locator('body');
  return root.first().ariaSnapshot();
}

/** Accessible names that do exist, so a wrong target can be corrected without another round trip. */
export async function candidates(page: Page, target: Target) {
  const missingContainer =
    target.within !== undefined && (await scopeOf(page, target).locator('xpath=.').count()) === 0;
  const tree = await snapshot(page, missingContainer ? { in: target.in } : target).catch(() => '');
  const lines = tree.split('\n').map((line) => line.trim().replace(/^- /, ''));
  const role = missingContainer
    ? /^(tabpanel|dialog|region|navigation|table|row|search|banner) "/
    : target.role
      ? new RegExp(`^${target.role}\\b`)
      : /^(button|tab|link|switch|textbox) /;
  const wanted = target.name?.toLowerCase();
  const matches = (line: string) =>
    role.test(line) || (wanted !== undefined && line.toLowerCase().includes(wanted));
  return {
    ...(missingContainer ? { missing: `--within ${target.within}` } : {}),
    candidates: lines
      .filter((line) => matches(line) && !/for more actions/.test(line))
      .slice(0, 25),
  };
}

/** Wait until the canvas shows a story, a docs page or an error, and say which. */
export async function waitForPreview(page: Page) {
  if (/[?&]path=\/settings/.test(page.url())) {
    return 'settings';
  }
  const preview = page.frameLocator(PREVIEW);
  await preview
    .locator('.sb-preparing-story, .sb-preparing-docs')
    .filter({ visible: true })
    .waitFor({ state: 'hidden', timeout: 60_000 });
  const settled = preview
    .locator('#storybook-root > *, #storybook-docs > *, .sb-errordisplay, .sb-nopreview')
    .filter({ visible: true })
    .first();
  await settled.waitFor({ timeout: 60_000 });
  await page
    .getByRole('progressbar', { name: 'Content is loading...' })
    .waitFor({ state: 'hidden', timeout: 60_000 });
  const broken = await preview
    .locator('.sb-errordisplay, .sb-nopreview')
    .filter({ visible: true })
    .count();
  return broken > 0 ? 'error' : 'rendered';
}

export function toUrl(base: string, path: string) {
  if (/^https?:/.test(path)) {
    if (new URL(path).origin !== new URL(base).origin) {
      throw new Refusal(
        `${path} is not the instance this run started.`,
        `Open a path instead. The run drives ${base}.`
      );
    }
    return path;
  }
  return /^\/(story|docs|settings|review)\b/.test(path)
    ? `${base}/?path=${path}`
    : `${base}/${path.replace(/^\//, '')}`;
}
