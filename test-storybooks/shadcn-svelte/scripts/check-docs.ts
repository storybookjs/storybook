/**
 * Compares every stories file with the shadcn-svelte docs page it comes from, at the commit the
 * stories were made from:
 *
 * - the meta's description is the page's description, and each story's description is the prose
 *   under its example's heading, verbatim;
 * - the stories are the page's examples, in order, named after their headings;
 * - each story draws the HTML its example draws, the spaces of text in a <pre> included (both
 *   rendered with Svelte's server renderer).
 *
 * Usage: yarn check-docs [page...]   e.g. yarn check-docs accordion button
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { parse } from "svelte/compiler";
import { createServer } from "vite";

const COMMIT = "7da90a37d6d55912dac175b6eac988e6830f0136";
const project = path.join(import.meta.dirname, "..");
const docs = path.join(project, "node_modules/.cache/shadcn-svelte", COMMIT);

if (!fs.existsSync(path.join(docs, "docs"))) {
	fs.mkdirSync(docs, { recursive: true });
	const git = (...args: string[]) => execFileSync("git", args, { cwd: docs, stdio: "ignore" });
	git("init", "-q");
	git("fetch", "-q", "--depth", "1", "https://github.com/huntabyte/shadcn-svelte.git", COMMIT);
	git("checkout", "-q", "FETCH_HEAD");
}
const registry = path.join(docs, "docs/src/lib/registry");
const pagesDir = path.join(docs, "docs/content/components");

// The docs show an example's code with `$lib/registry/` as `$lib/components/`. The CLI puts the
// hooks and the highlighter in `$lib/hooks` and `$lib`.
const rewrite = (code: string) =>
	code
		.replaceAll("$lib/registry/hooks/", "$lib/hooks/")
		.replaceAll("$lib/registry/lib/", "$lib/")
		.replaceAll("$lib/registry/", "$lib/components/");

type Example = { heading: string; prose: string; name: string };

// A page's examples: the heading each stands under and the prose between heading and example.
function readPage(file: string) {
	const md = fs.readFileSync(file, "utf8");
	const frontMatter = md.match(/^---\n([\s\S]*?)\n---/)![1];
	const examples: Example[] = [];
	let heading = "Demo";
	let prose: string[] = [];
	let code = false;
	let script = false;
	const lines = md.slice(frontMatter.length + 8).split("\n");
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (line.startsWith("```")) code = !code;
		if (!code && line.startsWith("<script")) script = true;
		if (script) {
			script = !line.startsWith("</script>");
			continue;
		}
		const title = !code && line.match(/^#{2,4} (.*)$/);
		if (title) {
			[heading, prose] = [title[1].trim(), []];
		} else if (!code && line.startsWith("<ComponentPreview")) {
			let tag = line;
			while (!tag.trimEnd().endsWith(">")) tag += lines[++i];
			examples.push({ heading, prose: prose.join("\n").trim(), name: tag.match(/name="([^"]+)"/)![1] });
			while (!tag.trimEnd().endsWith("/>") && !lines[i].includes("</ComponentPreview>")) i++;
			prose = [];
		} else {
			prose.push(line);
		}
	}
	return {
		title: frontMatter.match(/^title: (.*)$/m)![1].trim(),
		description: frontMatter.match(/^description: (.*)$/m)![1].trim(),
		examples,
	};
}

// What of the prose above an example is not prose on the docs page, and how the description holds
// it instead. Every such case is reported.
const notProse: [RegExp, string, string][] = [
	[/\n*\{#if viewerData\}[\s\S]*?\{\/if\}\n*/g, "", "without the source viewer that follows the text"],
	[/^<Callout[^>]*>\s*([\s\S]*?)\s*<\/Callout>$/, "$1", "the text of a callout, without its box"],
	[/^<DocsFigure caption="([^"]*)">$/, "$1", "the caption of the figure around the example"],
];

const exampleFile = (name: string) =>
	[`examples/${name}.svelte`, `blocks/${name}.svelte`]
		.map((file) => path.join(registry, file))
		.find((file) => fs.existsSync(file))!;

const server = await createServer({
	root: project,
	logLevel: "error",
	appType: "custom",
	server: { middlewareMode: true, hmr: false, ws: false },
	optimizeDeps: { noDiscovery: true, include: [] },
});
const { render } = await server.ssrLoadModule("svelte/server");
let drawn = 0;
// The whitespace of text counts only where it is drawn: in a <pre>, a <textarea> or an element with
// a `whitespace-pre` class. Elsewhere a run of it is one space. Whitespace between tags does not
// count: a grid or flex container, as most of these are, does not draw it.
const VOID = /^<(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)\b|\/>$/;
let kept: boolean[] = [];
function collapse(_: string, tag: string | undefined, text: string | undefined) {
	if (tag) {
		if (tag.startsWith("</")) kept.pop();
		else if (!VOID.test(tag)) {
			kept.push(kept.at(-1) || /^<(pre|textarea)\b|class="[^"]*\bwhitespace-pre/.test(tag));
		}
		return tag;
	}
	if (!text!.trim()) return "";
	return kept.at(-1) ? text! : text!.replace(/\s+/g, " ");
}

// The HTML a component draws inside the providers that the docs' layout mounts, without what differs
// from one render to the next: comments, the ids bits-ui and Svelte generate, and whitespace the
// browser does not draw.
async function draw(source: string) {
	const file = path.join(project, `src/stories/__check-${process.pid}-${drawn++}.svelte`);
	const root = file.replace(".svelte", "-root.svelte");
	fs.writeFileSync(file, source);
	fs.writeFileSync(
		root,
		`<script>import * as Tooltip from "$lib/components/ui/tooltip/index.js"; import C from "./${path.basename(file)}";</script><Tooltip.Provider><C /></Tooltip.Provider>`
	);
	try {
		kept = [];
		const { body } = render((await server.ssrLoadModule(root)).default, { props: {} });
		return body
			// Svelte's server renderer escapes a static attribute beside a spread twice; its client does not.
			.replaceAll("&amp;amp;", "&amp;")
			.replace(/<!--[\s\S]*?-->/g, "")
			.replace(/\b(?:bits-[\w-]*\d[\w-]*|s\d+|shadcn-s\d+|uid-?[\w-]*\d[\w-]*)\b/g, "ID")
			.trim()
			.replace(/(<[^>]*>)|([^<]+)/g, collapse);
	} catch (error) {
		return `throws: ${String((error as Error)?.message ?? error).split("\n")[0]}`;
	} finally {
		fs.rmSync(file, { force: true });
		fs.rmSync(root, { force: true });
	}
}

const only = process.argv.slice(2);
const exceptions: string[] = [];
let failed = false;
const counts = { descriptions: 0, descriptionsSame: 0, stories: 0, storiesSame: 0 };
for (const file of fs.readdirSync(pagesDir).sort()) {
	const base = file.replace(/\.md$/, "");
	if (file === "index.md" || (only.length && !only.includes(base))) continue;
	const page = readPage(path.join(pagesDir, file));
	const storiesFile = path.join(project, "src/stories", `${base}.stories.svelte`);
	const source = fs.readFileSync(storiesFile, "utf8");
	const ast = parse(source, { modern: true });
	const module = source.slice(ast.module!.content.start, ast.module!.content.end);
	const instance = ast.instance ? source.slice(ast.instance.content.start, ast.instance.content.end) : "";

	counts.descriptions++;
	const meta = module.match(/\/\*\* ([\s\S]*?) \*\/\n\tconst \{ Story \} = preview\.meta/)?.[1];
	if (meta === page.description) counts.descriptionsSame++;
	else exceptions.push(`${base}: the meta's description is ${JSON.stringify(meta)}`);

	const nodes = ast.fragment.nodes;
	const stories = nodes.filter((node) => node.type === "Component" && node.name === "Story");
	if (stories.length !== page.examples.length) {
		exceptions.push(`${base}: ${stories.length} stories for ${page.examples.length} examples`);
		failed = true;
	}
	const names = new Set<string>();
	for (const [i, example] of page.examples.entries()) {
		const story = stories[i] as (typeof stories)[number] & { start: number };
		if (!story) break;
		const attribute = (name: string) => story.attributes.find((a) => a.type === "Attribute" && a.name === name);
		const name = (attribute("name") as { value: { data: string }[] }).value[0].data;
		const label = `${base} / ${name}`;
		if (name !== example.heading && !(names.has(example.heading) && name.startsWith(example.heading))) {
			exceptions.push(`${label}: named after the heading "${example.heading}"`);
		}
		names.add(example.heading);

		// The description: the HTML comment right before the story, or its docs parameter.
		let prose = example.prose;
		for (const [pattern, replacement, reason] of notProse) {
			if (pattern.test(prose)) exceptions.push(`${label}: the description is ${reason}`);
			prose = prose.replace(pattern, replacement).trim();
		}
		const index = nodes.indexOf(story);
		const before = nodes[index - 1]?.type === "Text" ? nodes[index - 2] : nodes[index - 1];
		const parameter = source.slice(story.start, story.fragment.nodes[0]?.start ?? story.end).match(/story: ("(?:[^"\\]|\\.)*")/);
		const description =
			before?.type === "Comment" ? before.data.trim() : parameter ? (JSON.parse(parameter[1]) as string) : "";
		if (parameter) exceptions.push(`${label}: the description holds \`-->\`, so it is the story's docs parameter`);
		if (prose) {
			counts.descriptions++;
			if (description === prose) counts.descriptionsSame++;
			else exceptions.push(`${label}: the description differs from the docs`);
		} else if (description) {
			exceptions.push(`${label}: a description where the docs have no prose`);
		}

		// The markup: the story as a component of its own, with the file's scripts.
		counts.stories++;
		const children = story.fragment.nodes;
		const markup = children.length ? source.slice(children[0].start, children.at(-1)!.end) : "";
		const storyModule = module.replace(/^\s*import preview from .*$/m, "").replace(/\/\*\*[\s\S]*$/, "");
		const component = `<script module lang="ts">${storyModule}</script>\n<script lang="ts">${instance}</script>\n${markup}`;
		const original = rewrite(fs.readFileSync(exampleFile(example.name), "utf8"));
		const [expected, actual] = [await draw(original), await draw(component)];
		if (expected.startsWith("throws") || actual.startsWith("throws")) {
			exceptions.push(`${label}: cannot be compared, the ${expected.startsWith("throws") ? `example ${expected}` : `story ${actual}`}`);
		} else if (expected !== actual) {
			let at = 0;
			while (expected[at] === actual[at]) at++;
			exceptions.push(`${label}: draws …${actual.slice(Math.max(0, at - 30), at + 50)}… where ${example.name} draws …${expected.slice(Math.max(0, at - 30), at + 50)}…`);
		} else {
			counts.storiesSame++;
		}
	}
}
await server.close();

console.log(`${counts.descriptionsSame}/${counts.descriptions} descriptions are the docs' text`);
console.log(`${counts.storiesSame}/${counts.stories} stories draw what their docs example draws`);
for (const exception of exceptions) console.log(`- ${exception}`);
process.exitCode =
	failed || counts.descriptionsSame < counts.descriptions || counts.storiesSame < counts.stories ? 1 : 0;
