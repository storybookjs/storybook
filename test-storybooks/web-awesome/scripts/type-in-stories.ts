// Types in the code of every story as a person does, and reports what live editing makes of it.
//
// For each story it opens the story's page, waits for its code under the story, clicks in it, types
// ` zq` at its end and waits for the story to draw it, then deletes what it typed with Backspace
// and compares what the story draws with what it drew at first. It reads the page and never calls
// the preview itself. Per story it says:
//
// - whether the code is shown, whether it can be typed in, and whether it is the story's own html,
//   as the story file writes it;
// - whether the story redraws what was typed, with no error under the code;
// - whether the story draws the same DOM from its own code, given back by typing;
// - which element the controls are for when the page loads;
// - what the html uses that its code does not show: Web Awesome's utility classes, which the
//   preview's stylesheet holds, and files of the docs site, which `public/` holds.
//
// Usage: yarn type-in-stories [story id filter]   (after `yarn build-storybook`, or with
// STORYBOOK_URL of a running one). Writes the results to type-in-stories.json.
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

import { chromium, type Frame, type Page } from 'playwright';
import sirv from 'sirv';
import { storyNameFromExport, toId } from 'storybook/internal/csf';

import { undrawn } from './undrawn.ts';

type Written = { html: string; utilities: boolean; files: boolean };
const written = new Map<string, Written>();
const storiesDir = path.join(import.meta.dirname, '../src/stories');
for (const file of fs.readdirSync(storiesDir)) {
  const source = fs.readFileSync(path.join(storiesDir, file), 'utf8');
  const title = /title: '([^']+)'/.exec(source)![1];
  for (const [, name, literal] of source.matchAll(/export const (\w+) = meta\.story\(\(\) => `\n([\s\S]*?)\n`\);/g)) {
    const html = literal.replace(/\\(\\|`|\$\{)/g, '$1');
    written.set(toId(title, storyNameFromExport(name)), {
      html,
      utilities: /class="[^"]*\bwa-/.test(html),
      files: /(src|href|image)="(assets|examples)\/|from '\.\/dist\//.test(html),
    });
  }
}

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

// What a story draws, without what differs from one drawing of the same html to the next: its
// scripts, which the story file's drawing moves out of the story and typed html keeps in place,
// and the ids Web Awesome makes up, with a number or at random.
// Also the same drawing with each element's attributes in order of their names.
const drawn = (frame: Frame) =>
  frame.evaluate(() => {
    const root = document.querySelector('#storybook-root')?.cloneNode(true) as HTMLElement | undefined;
    if (!root) return '';
    root.querySelectorAll('script').forEach(script => script.remove());
    for (const element of root.querySelectorAll('*')) {
      for (const attribute of [...element.attributes]) {
        if (/^(id|for|aria-(controls|labelledby|describedby|owns|activedescendant))$/.test(attribute.name))
          element.setAttribute(attribute.name, attribute.value.replace(/[\w-]*[A-Z0-9][\w-]*/g, '#'));
      }
    }
    const html = () => root.innerHTML.replace(/<!--[^>]*-->/g, '').trim();
    const raw = html();
    for (const element of root.querySelectorAll('*')) {
      const attributes = [...element.attributes].map(a => [a.name, a.value]).sort(([a], [b]) => a.localeCompare(b));
      for (const [name] of attributes) element.removeAttribute(name);
      for (const [name, value] of attributes) element.setAttribute(name, value);
    }
    return { raw, sorted: html() };
  });
const text = (frame: Frame) => frame.evaluate(() => document.querySelector('#storybook-root')?.textContent ?? '');
const codeError = (page: Page) =>
  page
    .locator('[data-testid="story-code"] [role="alert"]')
    .first()
    .innerText({ timeout: 200 })
    .catch(() => undefined);
// Each reason a story falls short, after the ones before it.
const note = (result: { detail?: string }, detail: string) => {
  result.detail = result.detail ? `${result.detail}; ${detail}` : detail;
};
// A file of this Storybook it could not load is an error of the page: the browser says no more
// than "Failed to load resource" in the console. The docs site lacks `logo.svg` too.
const missingFile = (url: string, response: { status: () => number; url: () => string }) =>
  response.status() >= 400 && response.url().startsWith(new URL(url).origin) && !response.url().endsWith('/assets/images/logo.svg');
const until = async (check: () => Promise<boolean>, timeout: number) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  return false;
};

type Result = {
  id: string;
  rendered: boolean;
  shown: boolean;
  readOnly: boolean;
  own?: boolean;
  redraws?: boolean;
  same?: boolean;
  sameUpToOrder?: boolean;
  table?: string;
  utilities: boolean;
  files: boolean;
  detail?: string;
};

const browser = await chromium.launch();
const results: Result[] = [];
const queue = [...storyIds];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
    let pageError: string | undefined;
    page.on('pageerror', error => (pageError ??= error.message));
    page.on('response', response => {
      if (missingFile(url, response)) pageError ??= `${response.status()} ${new URL(response.url()).pathname}`;
    });
    page.on('console', message => {
      if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) pageError ??= message.text();
    });
    for (let id = queue.shift(); id; id = queue.shift()) {
      pageError = undefined;
      const story = written.get(id);
      const result: Result = {
        id,
        rendered: false,
        shown: false,
        readOnly: false,
        utilities: story?.utilities ?? false,
        files: story?.files ?? false,
      };
      results.push(result);
      try {
        await page.goto(`${url}/?path=/story/${id}`);
        const frame = await until(async () => !!page.frame({ url: /iframe\.html/ }), 15_000).then(() =>
          page.frame({ url: /iframe\.html/ })!,
        );
        result.rendered = await frame
          .waitForFunction(
            () =>
              (function sized(root: ParentNode): boolean {
                return [...root.querySelectorAll('*')].some(element => {
                  const { width, height } = element.getBoundingClientRect();
                  return (width > 0 && height > 0) || (!!element.shadowRoot && sized(element.shadowRoot));
                });
              })(document.querySelector('#storybook-root')!),
            undefined,
            { timeout: 20_000 },
          )
          .then(
            () => !pageError,
            () => false,
          );
        // and every Web Awesome element in it is drawn as a component
        if (result.rendered && !(await until(async () => (await frame.evaluate(undrawn)).length === 0, 5_000))) {
          result.rendered = false;
          note(result, `not drawn as a component: ${(await frame.evaluate(undrawn)).join(', ')}`);
        }
        const shown = page.locator('[data-testid="story-code"] pre[role="textbox"]');
        result.shown = await until(
          async () => !!(await shown.textContent({ timeout: 500 }).catch(() => ''))?.trim(),
          30_000,
        );
        if (!result.shown) continue;
        result.readOnly = !(await until(async () => (await shown.getAttribute('aria-readonly')) === 'false', 15_000));
        result.table = await page.evaluate(() => {
          const header = [...document.querySelectorAll('th, [role="columnheader"]')].find(
            e => e.textContent?.trim() === 'Control',
          );
          return header?.parentElement?.firstElementChild?.textContent?.trim();
        });
        if (result.readOnly) continue;
        await shown.click();
        const content = page.locator('.cm-content[contenteditable="true"]');
        if (
          !(await content.waitFor({ timeout: 15_000 }).then(
            () => true,
            () => false,
          ))
        ) {
          result.readOnly = true;
          note(result, 'the editor did not turn editable');
          continue;
        }
        // the whole code, which the editor draws only as far as it is in view
        const code = await content.evaluate(
          element => (element as any).cmTile?.view?.state.doc.toString() ?? element.innerText,
        );
        result.own = code === story?.html.trim();
        if (!result.own) {
          const [a, b] = [code, story?.html.trim() ?? ''];
          let at = 0;
          while (at < a.length && a[at] === b[at]) at++;
          result.detail = `shown ${JSON.stringify(a.slice(Math.max(0, at - 20), at + 50))} ≠ written ${JSON.stringify(b.slice(Math.max(0, at - 20), at + 50))}`;
        }
        // what a story measures or animates settles before it is compared
        await page.waitForTimeout(800);
        const before = await drawn(frame);
        await page.keyboard.press('ControlOrMeta+End');
        await page.keyboard.type(' zq', { delay: 40 });
        pageError = undefined;
        result.redraws = await until(
          async () => (await text(frame)).includes('zq') || !!(await codeError(page)),
          8_000,
        );
        await page.waitForTimeout(1_000);
        const error = await codeError(page);
        if (error || pageError) {
          result.redraws = false;
          note(result, (error ?? pageError)!.split('\n')[0]);
        } else if (!(await text(frame)).includes('zq')) {
          result.redraws = false;
          note(result, 'the story did not draw what was typed');
        }
        if (!result.redraws) continue;
        // Deleting `zq` and not the space before it leaves the code one space longer than the shown
        // code, so the story is drawn from the typed code: typed back to the shown code exactly,
        // Storybook draws the story file again. A space after the last tag draws no other DOM.
        await page.keyboard.press('Escape');
        for (let i = 0; i < 2; i++) await page.keyboard.press('Backspace');
        const typed = await content.evaluate(
          element => (element as any).cmTile?.view?.state.doc.toString() ?? element.innerText,
        );
        if (typed !== `${code} `) {
          note(result, 'the typed code is not the shown code and a space');
          continue;
        }
        await until(async () => !(await text(frame)).includes('zq'), 8_000);
        await page.waitForTimeout(800);
        const after = await drawn(frame);
        const drawError = (await codeError(page)) || pageError;
        const clean = !drawError;
        result.same = before.raw === after.raw && clean;
        // an element can set the same attributes in another order when it draws again
        result.sameUpToOrder = before.sorted === after.sorted && clean;
        if (!result.same && drawError) {
          note(result, drawError.split('\n')[0]);
        } else if (!result.same) {
          const [a, b] = [before.raw, after.raw];
          let at = 0;
          while (at < a.length && a[at] === b[at]) at++;
          note(result, `${a.slice(Math.max(0, at - 30), at + 70)} ≠ ${b.slice(Math.max(0, at - 30), at + 70)}`);
        }
      } catch (error) {
        note(result, `script: ${String(error).split('\n')[0]}`);
      }
    }
    await page.close();
  }),
);
await browser.close();
server?.close();

fs.writeFileSync(path.join(import.meta.dirname, '../type-in-stories.json'), JSON.stringify(results, null, 1));
const count = (test: (r: Result) => boolean | undefined) => results.filter(test).length;
const editable = (r: Result) => r.shown && !r.readOnly && r.own && r.redraws;
console.log(`${results.length} stories`);
console.log(`  render: ${count(r => r.rendered)}`);
console.log(`  show code: ${count(r => r.shown)}, read-only: ${count(r => r.shown && r.readOnly)}`);
console.log(`  editable (own html, typed, redrawn, no error): ${count(editable)}`);
console.log(
  `  same DOM from their own code, typed (of those that redraw): ${count(r => r.same)}` +
    `, and up to the order of attributes: ${count(r => r.sameUpToOrder)}`,
);
console.log(
  `  use what the code does not show: ${count(r => r.utilities || r.files)}` +
    ` (utility classes: ${count(r => r.utilities)}, files of the docs site: ${count(r => r.files)})`,
);
for (const r of results.sort((a, b) => a.id.localeCompare(b.id))) {
  const flags = [
    !r.rendered && 'not rendered',
    r.shown ? (r.readOnly ? 'read-only' : '') : 'no code',
    r.own === false && 'not its own html',
    r.redraws === false && 'no redraw',
    r.same === false && (r.sameUpToOrder ? 'other order of attributes' : 'other DOM'),
  ].filter(Boolean);
  if (flags.length) console.log(`✗ ${r.id}: ${flags.join(', ')}${r.detail ? ` — ${r.detail.slice(0, 200)}` : ''}`);
}
