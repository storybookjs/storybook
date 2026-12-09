// Renders every story of the built Storybook once and reports the ones that fail: an error of the
// page, an error in the console (a component logs its own there, and what a story's script throws),
// nothing visible, or a Web Awesome element that is not drawn as a component (see `undrawn.ts`).
//
// Usage: yarn smoke [story id filter]   (after `yarn build-storybook`, or with STORYBOOK_URL of a
// running one)
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

import { chromium } from 'playwright';
import sirv from 'sirv';

import { undrawn } from './undrawn.ts';

// A running Storybook at STORYBOOK_URL, or else the static build, served here.
const server = process.env.STORYBOOK_URL
  ? undefined
  : http.createServer(sirv(path.join(import.meta.dirname, '../storybook-static'))).listen(0);
const url = process.env.STORYBOOK_URL ?? `http://localhost:${(server!.address() as AddressInfo).port}`;
const filter = process.argv[2] ?? '';
const index = (await (await fetch(`${url}/index.json`)).json()) as {
  entries: Record<string, { id: string; type: string }>;
};
const storyIds = Object.values(index.entries)
  .filter(entry => entry.type === 'story' && entry.id.includes(filter))
  .map(entry => entry.id);

const browser = await chromium.launch();

const failures: { id: string; error: string }[] = [];
const queue = [...storyIds];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    const page = await browser.newPage();
    let pageError: string | undefined;
    page.on('pageerror', error => (pageError ??= error.message));
    // A file of this Storybook it could not load, which the console names no more than "Failed to
    // load resource". The docs site lacks `logo.svg` too.
    page.on('response', response => {
      if (
        response.status() >= 400 &&
        response.url().startsWith(new URL(url).origin) &&
        !response.url().endsWith('/assets/images/logo.svg')
      )
        pageError ??= `${response.status()} ${new URL(response.url()).pathname}`;
    });
    page.on('console', message => {
      // any error a component or a story's script logs
      if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) pageError ??= message.text();
    });
    for (let id = queue.shift(); id; id = queue.shift()) {
      pageError = undefined;
      await page.goto(`${url}/iframe.html?id=${id}&viewMode=story`);
      const outcome = await page
        .waitForFunction(
          () =>
            document.body.classList.contains('sb-show-errordisplay')
              ? 'error'
              : // Something the story draws has a size, also inside a shadow root: an element
                // such as `wa-pagination` draws no box of its own.
                (function sized(root: ParentNode): boolean {
                    return [...root.querySelectorAll('*')].some(element => {
                      const { width, height } = element.getBoundingClientRect();
                      return (width > 0 && height > 0) || (!!element.shadowRoot && sized(element.shadowRoot));
                    });
                  })(document.querySelector('#storybook-root')!)
                ? 'rendered'
                : false,
          undefined,
          { timeout: 15_000 },
        )
        .then(handle => handle.jsonValue())
        .catch(() => 'timeout');
      // An error a component logs while it draws comes a moment later, as does a component its
      // module defines.
      await page.waitForTimeout(300);
      const notDrawn =
        outcome === 'rendered'
          ? await page
              .waitForFunction(`(${undrawn})().length === 0`, undefined, { timeout: 5_000 })
              .then(
                () => [],
                () => page.evaluate(undrawn),
              )
          : [];
      if (outcome !== 'rendered' || pageError || notDrawn.length) {
        const shown = await page
          .locator('#error-message')
          .innerText()
          .catch(() => '');
        failures.push({
          id,
          error:
            pageError ??
            (notDrawn.length
              ? `not drawn as a component: ${notDrawn.join(', ')}`
              : shown || (outcome === 'timeout' ? 'nothing visible' : String(outcome))),
        });
      }
    }
    await page.close();
  }),
);

await browser.close();
server?.close();

console.log(`${storyIds.length - failures.length}/${storyIds.length} stories render`);
for (const { id, error } of failures.sort((a, b) => a.id.localeCompare(b.id))) {
  console.log(`✗ ${id}: ${error.split('\n')[0].slice(0, 200)}`);
}
process.exitCode = failures.length > 0 ? 1 : 0;
