/**
 * Gives every story of the built Storybook its own shown code back, and reports the stories whose
 * code cannot be edited, does not run, or draws another story than the one it is the code of.
 *
 * The code is what the Controls panel of the story's page shows. It goes to the story's preview as
 * the editor gives typed code to it, without the editor's check that skips code equal to what it
 * shows.
 *
 * Usage: yarn round-trip [story id filter]   (after `yarn build-storybook`, or with STORYBOOK_URL
 * of a running one)
 */
import { chromium, type Frame } from "playwright";

import { serveStorybook, storyIds } from "./serve.ts";

const { url, close } = serveStorybook();
const ids = await storyIds(url, process.argv[2]);
const browser = await chromium.launch();

type Result = {
	id: string;
	outcome: "same" | "different" | "error" | "read-only" | "no code";
	detail?: string;
};

// What a story draws: its elements with their attributes, and its text as it is drawn, with the
// spaces an element collapses collapsed. Without what differs from one render of the same markup to
// another: the ids that bits-ui, Svelte and the components make.
const drawn = (preview: Frame) =>
	preview.evaluate(() => {
		const print = (node: Node): string => {
			if (node.nodeType === Node.TEXT_NODE) {
				const parent = node.parentElement!;
				const text = node.textContent ?? "";
				if (getComputedStyle(parent).whiteSpace.startsWith("pre")) return text;
				return text.trim() ? text.replace(/\s+/g, " ") : "";
			}
			if (!(node instanceof Element)) return "";
			const attributes = [...node.attributes]
				.map(({ name, value }) => {
					// Ids are counted per render.
					const id = /^(id|for|aria-(controls|labelledby|describedby)|data-[\w-]*id)$/.test(name);
					return ` ${name}="${id ? value.replace(/\d+/g, "N") : value}"`;
				})
				.join("");
			const children = [...node.childNodes].map(print).join("").replace(/^ | $/g, "").replace(/> /g, ">").replace(/ </g, "<");
			return `<${node.localName}${attributes}>${children}</${node.localName}>`;
		};
		const root = document.querySelector("#storybook-root");
		return (root ? print(root) : "").replace(
			/\b(?:bits-[\w-]*\d[\w-]*|[cs]\d+|shadcn-s\d+|uid-?[\w-]*\d[\w-]*)\b/g,
			"ID"
		);
	});

const results: Result[] = [];
const queue = [...ids];
await Promise.all(
	Array.from({ length: 6 }, async () => {
		const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
		for (let id = queue.shift(); id; id = queue.shift()) {
			let pageError: string | undefined;
			const onError = (error: Error) => (pageError ??= error.message);
			page.on("pageerror", onError);
			try {
				await page.goto(`${url}/?path=/story/${id}`);
				const preview = page.frameLocator("#storybook-preview-iframe");
				await preview.locator("#storybook-root *").first().waitFor({ state: "attached" });
				// The editor loads when someone clicks in the code: click in it as they would. It is
				// typable once the preview says it may be.
				const shown = page.locator('[data-testid="story-code"] pre[role="textbox"]');
				const typable = await shown
					.and(page.locator('[aria-readonly="false"]'))
					.waitFor({ timeout: 15_000 })
					.then(
						() => true,
						() => false
					);
				if (!typable) {
					const readOnly = await page.evaluate(async (storyId) => {
						const win = (document.getElementById("storybook-preview-iframe") as HTMLIFrameElement)
							.contentWindow as any;
						return (await win.__STORYBOOK_PREVIEW__.storyCode({ storyId }))?.readOnly as
							| string
							| undefined;
					}, id);
					results.push({ id, outcome: "read-only", detail: readOnly ?? "not typable" });
					continue;
				}
				await shown.click();
				await page.locator(".cm-content").waitFor({ timeout: 15_000 }).catch(() => undefined);
				await page.waitForTimeout(800);
				const frame = page.frame({ url: /iframe\.html/ })!;
				const state = await page.evaluate(async (storyId) => {
					const content = document.querySelector<HTMLElement & { cmTile?: any }>(".cm-content");
					const win = (document.getElementById("storybook-preview-iframe") as HTMLIFrameElement)
						.contentWindow as any;
					const said = await win.__STORYBOOK_PREVIEW__.storyCode({ storyId });
					return {
						code: content?.cmTile?.view?.state.doc.toString() as string | undefined,
						editable: content?.getAttribute("contenteditable") === "true",
						readOnly: said?.readOnly as string | undefined,
					};
				}, id);
				if (state.code === undefined) {
					results.push({ id, outcome: "no code" });
					continue;
				}
				if (!state.editable) {
					results.push({ id, outcome: "read-only", detail: state.readOnly ?? "not live" });
					continue;
				}
				// A story that measures its images measures them again once they are in.
				await frame.waitForFunction(() => [...document.images].every((image) => image.complete));
				await page.waitForTimeout(300);
				const before = await drawn(frame);
				const said = await page.evaluate(
					async ({ storyId, code }) => {
						const win = (document.getElementById("storybook-preview-iframe") as HTMLIFrameElement)
							.contentWindow as any;
						const preview = win.__STORYBOOK_PREVIEW__;
						await preview.updateStoryCode({ storyId, code });
						// An error of the render itself is said once the story was drawn.
						await new Promise((resolve) => setTimeout(resolve, 600));
						return preview.storyCode({ storyId });
					},
					{ storyId: id, code: state.code }
				);
				const after = await drawn(frame);
				if (said?.error) {
					results.push({ id, outcome: "error", detail: said.error.message });
				} else if (pageError) {
					results.push({ id, outcome: "error", detail: pageError });
				} else if (said?.code !== state.code) {
					results.push({ id, outcome: "error", detail: "the preview did not take the code" });
				} else if (before !== after) {
					let at = 0;
					while (before[at] === after[at]) at++;
					results.push({
						id,
						outcome: "different",
						detail: `${before.slice(at, at + 80)} ≠ ${after.slice(at, at + 80)}`,
					});
				} else {
					results.push({ id, outcome: "same" });
				}
			} catch (error) {
				results.push({ id, outcome: "error", detail: `round trip: ${String(error).split("\n")[0]}` });
			} finally {
				page.off("pageerror", onError);
			}
		}
		await page.close();
	})
);

await browser.close();
close();

const count = (outcome: Result["outcome"]) => results.filter((r) => r.outcome === outcome).length;
console.log(
	`${ids.length} stories: ${count("same")} draw the same story from their own code, ` +
		`${count("different")} draw another, ${count("error")} fail, ` +
		`${count("read-only")} are read-only, ${count("no code")} show no code`
);
for (const { id, outcome, detail } of results.sort((a, b) => a.id.localeCompare(b.id))) {
	if (outcome !== "same") console.log(`✗ ${outcome} ${id}: ${detail?.split("\n")[0] ?? ""}`);
}
process.exitCode = results.every((r) => r.outcome === "same") ? 0 : 1;
