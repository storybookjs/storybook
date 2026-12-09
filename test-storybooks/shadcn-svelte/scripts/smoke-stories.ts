/**
 * Renders every story of the built Storybook once and reports the ones that fail.
 *
 * Usage: yarn smoke [story id filter]   (after `yarn build-storybook`, or with STORYBOOK_URL of a
 * running one)
 */
import { chromium } from "playwright";

import { serveStorybook, storyIds } from "./serve.ts";

const { url, close } = serveStorybook();
const ids = await storyIds(url, process.argv[2]);
const browser = await chromium.launch();

const failures: { id: string; error: string }[] = [];
const queue = [...ids];
await Promise.all(
	Array.from({ length: 6 }, async () => {
		const page = await browser.newPage();
		let pageError: string | undefined;
		page.on("pageerror", (error) => (pageError ??= error.message));
		for (let id = queue.shift(); id; id = queue.shift()) {
			pageError = undefined;
			const outcome = await page
				.goto(`${url}/iframe.html?id=${id}&viewMode=story`)
				.then(() => page
				.waitForFunction(
					() =>
						document.body.classList.contains("sb-show-errordisplay")
							? "error"
							: // Something the story drew has a size: a story drawn without one cannot be seen.
								[...document.querySelectorAll("#storybook-root *")].some((element) => {
									const { width, height } = element.getBoundingClientRect();
									return width > 1 && height > 1;
								})
								? "rendered"
								: false,
					undefined,
					{ timeout: 15_000 }
				)
				.then((handle) => handle.jsonValue()))
				.catch(() => "timeout");
			if (outcome !== "rendered" || pageError) {
				const shown = await page
					.locator("#error-message")
					.innerText()
					.catch(() => "");
				failures.push({
					id,
					error: pageError ?? (shown || (outcome === "timeout" ? "nothing visible" : String(outcome))),
				});
			}
		}
		await page.close();
	})
);

await browser.close();
close();

console.log(`${ids.length - failures.length}/${ids.length} stories render`);
for (const { id, error } of failures) {
	console.log(`✗ ${id}: ${error.split("\n")[0]}`);
}
process.exitCode = failures.length > 0 ? 1 : 0;
