/**
 * Renders every story of the built Storybook once and reports the ones that fail: an error of the
 * page, an error in the console (Angular logs its own there, and what a story's code throws while
 * Angular draws it), or nothing visible.
 *
 * Usage: yarn smoke [story id filter]   (after `yarn build-storybook`, or with STORYBOOK_URL of a
 * running one)
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

import { chromium } from 'playwright';
import sirv from 'sirv';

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
	.filter((entry) => entry.type === 'story' && entry.id.includes(filter))
	.map((entry) => entry.id);

const browser = await chromium.launch();

const failures: { id: string; error: string }[] = [];
const queue = [...storyIds];
await Promise.all(
	Array.from({ length: 6 }, async () => {
		const page = await browser.newPage();
		let pageError: string | undefined;
		page.on('pageerror', (error) => (pageError ??= error.message));
		page.on('console', (message) => {
			// any error Angular logs, not only its own codes: a story's code can throw too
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
							: // Something the story draws has a size.
								[...document.querySelectorAll('#storybook-root *')].some((element) => {
										const { width, height } = element.getBoundingClientRect();
										return width > 1 && height > 1;
									})
								? 'rendered'
								: false,
					undefined,
					{ timeout: 15_000 },
				)
				.then((handle) => handle.jsonValue())
				.catch(() => 'timeout');
			// An error Angular logs while it draws comes a moment later.
			await page.waitForTimeout(300);
			if (outcome !== 'rendered' || pageError) {
				const shown = await page
					.locator('#error-message')
					.innerText()
					.catch(() => '');
				failures.push({
					id,
					error: pageError ?? (shown || (outcome === 'timeout' ? 'nothing visible' : String(outcome))),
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
