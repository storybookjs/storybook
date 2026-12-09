/**
 * Types in the code of every story as a person does, and reports what live editing makes of it.
 *
 * For each story it opens the story's page, waits for its code under the story, clicks in it, types
 * ` zq` at its end and waits for the story to draw it, then deletes what it typed with Backspace
 * and compares what the story draws with what it drew at first. It reads the page and never calls
 * the preview itself. Per story it says:
 *
 * - whether the code is shown, whether it can be typed in, and whether it is the story's own
 *   template, as the story file writes it;
 * - whether the story redraws what was typed, with no error under the code;
 * - whether the story draws the same DOM from its own code, given back by typing, and if not,
 *   whether that drawing lacks only attributes (a static attribute that sets an input is in the DOM
 *   when the file draws the story) and whether it looks different: the story's frame as pixels;
 * - which element the controls are for when the page loads;
 * - which names the template reads that its code does not show: values and functions of the
 *   story's `props`, pipes, and providers of `moduleMetadata` (read from the story file).
 *
 * Usage: yarn type-in-stories [story id filter]   (after `yarn build-storybook`, or with
 * STORYBOOK_URL of a running one; PAGES sets how many pages type at once, 4 by default). Writes the
 * results to type-in-stories.json, and the two pictures of a story that differ to
 * ~/storybook-shots/shadcn-angular-example/typed-back.
 */
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

import * as ng from '@angular/compiler';
import { chromium, type Frame, type Page } from 'playwright';
import sirv from 'sirv';
import { storyNameFromExport, toId } from 'storybook/internal/csf';
import ts from 'typescript';

// ---- what each story file says --------------------------------------------------------------------
type Written = { template: string; props: string[]; icons: boolean; helper: boolean };
const written = new Map<string, Written>();
const storiesDir = path.join(import.meta.dirname, '../src/stories');
for (const file of fs.readdirSync(storiesDir)) {
	const source = ts.createSourceFile(file, fs.readFileSync(path.join(storiesDir, file), 'utf8'), ts.ScriptTarget.Latest, true);
	let title = '';
	let icons = false;
	const selectors = new Set<string>();
	for (const statement of source.statements) {
		if (ts.isClassDeclaration(statement)) {
			const selector = /selector: '([^']+)'/.exec(statement.getText(source))?.[1];
			if (selector) selectors.add(selector);
		}
		if (!ts.isVariableStatement(statement)) continue;
		const declaration = statement.declarationList.declarations[0];
		const name = (declaration.name as ts.Identifier).text;
		const text = declaration.initializer?.getText(source) ?? '';
		const exported = statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
		if (name !== 'meta' && !exported) continue;
		if (name === 'meta') {
			title = /title: '([^']+)'/.exec(text)![1];
			icons = text.includes('provideIcons(');
			continue;
		}
		// the template and the props of its render
		let template = '';
		const props: string[] = [];
		const visit = (node: ts.Node) => {
			if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === 'template') {
				const init = node.initializer;
				if (ts.isNoSubstitutionTemplateLiteral(init) || ts.isStringLiteral(init)) template = init.text;
			}
			if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === 'props') {
				for (const p of (node.initializer as ts.ObjectLiteralExpression).properties) props.push(p.name!.getText(source));
			}
			ts.forEachChild(node, visit);
		};
		visit(declaration);
		// an example that stays a component of the file is drawn by its tag alone
		const tag = /^\s*<([\w-]+)\s*\/>\s*$/.exec(template)?.[1];
		const helper = !!tag && selectors.has(tag);
		written.set(toId(title, storyNameFromExport(name)), { template, props, icons, helper });
	}
}

// The names a template reads from outside it: a read whose name no scope around it declares. A
// template reference, a `let-` variable, a `@for` item, an `@if` alias, a `@let` and an arrow
// function's parameter each declare a name for what they enclose.
function outsideNames(template: string) {
	const reads = new Set<string>();
	const pipes = new Set<string>();
	const parsed = ng.parseTemplate(template, 'story.html');
	const visitExpression = (ast: unknown, scope: Set<string>) => {
		if (!(ast instanceof ng.AST)) return;
		if (ast instanceof ng.ASTWithSource) return visitExpression(ast.ast, scope);
		if (ast instanceof ng.PropertyRead && ast.receiver instanceof ng.ImplicitReceiver && !(ast.receiver instanceof ng.ThisReceiver))
			if (!scope.has(ast.name) && !ast.name.startsWith('$')) reads.add(ast.name);
		if (ast instanceof ng.BindingPipe) pipes.add(ast.name);
		const parameters = (ast as any).parameters as { name: string }[] | undefined;
		const inner = Array.isArray(parameters) ? new Set([...scope, ...parameters.map((p) => p.name)]) : scope;
		for (const key of Object.keys(ast)) {
			const child = (ast as any)[key];
			if (Array.isArray(child)) child.forEach((c) => visitExpression(c, inner));
			else visitExpression(child, inner);
		}
	};
	// the names nodes declare for each other: a `#ref` and a `@let` reach their siblings too
	const visitNodes = (nodes: any[], outer: Set<string>) => {
		const scope = new Set(outer);
		const collect = (n: any) => {
			for (const ref of n.references ?? []) scope.add(ref.name);
			if (n instanceof ng.TmplAstLetDeclaration) scope.add(n.name);
			if (n instanceof ng.TmplAstElement) n.children.forEach(collect);
		};
		nodes.forEach(collect);
		for (const node of nodes) visit(node, scope);
	};
	const visit = (node: any, scope: Set<string>) => {
		if (node instanceof ng.TmplAstBoundText) visitExpression(node.value, scope);
		if (node instanceof ng.TmplAstLetDeclaration) visitExpression(node.value, scope);
		if (node instanceof ng.TmplAstElement || node instanceof ng.TmplAstTemplate) {
			const inner = new Set(scope);
			if (node instanceof ng.TmplAstTemplate) {
				for (const v of node.variables) inner.add(v.name);
				for (const ref of node.references) inner.add(ref.name);
				for (const a of node.templateAttrs) if ('value' in a) visitExpression(a.value, inner);
			}
			for (const input of node.inputs) visitExpression(input.value, scope);
			for (const output of node.outputs) visitExpression(output.handler, scope);
			visitNodes(node.children, inner);
			return;
		}
		if (node instanceof ng.TmplAstForLoopBlock) {
			visitExpression(node.expression, scope);
			visitNodes(node.children, new Set([...scope, node.item.name, ...node.contextVariables.map((v) => v.name)]));
			if (node.empty) visitNodes(node.empty.children, scope);
			return;
		}
		if (node instanceof ng.TmplAstIfBlock) {
			for (const branch of node.branches) {
				visitExpression(branch.expression, scope);
				visitNodes(branch.children, branch.expressionAlias ? new Set([...scope, branch.expressionAlias.name]) : scope);
			}
			return;
		}
		if (node instanceof ng.TmplAstSwitchBlock) {
			visitExpression(node.expression, scope);
			for (const c of node.cases) {
				visitExpression(c.expression, scope);
				visitNodes(c.children, scope);
			}
			return;
		}
		if (Array.isArray(node?.children)) visitNodes(node.children, scope);
	};
	visitNodes(parsed.nodes, new Set());
	return { reads: [...reads], pipes: [...pipes] };
}

// ---- the browser ----------------------------------------------------------------------------------
const server = process.env.STORYBOOK_URL
	? undefined
	: http.createServer(sirv(path.join(import.meta.dirname, '../storybook-static'))).listen(0);
const url = process.env.STORYBOOK_URL ?? `http://localhost:${(server!.address() as AddressInfo).port}`;
const filter = process.argv[2] ?? '';
const index = (await (await fetch(`${url}/index.json`)).json()) as { entries: Record<string, { id: string; type: string }> };
const storyIds = Object.values(index.entries)
	.filter((entry) => entry.type === 'story' && entry.id.includes(filter))
	.map((entry) => entry.id);

// What a story draws, without what differs from one drawing of the same template to the next: the
// attributes Angular gives a compiled component, and the numbers in the ids spartan counts up.
const drawn = (frame: Frame) =>
	frame.evaluate(() => {
		const root = document.querySelector('#storybook-root')?.cloneNode(true) as HTMLElement | undefined;
		if (!root) return '';
		for (const element of root.querySelectorAll('*')) {
			for (const attribute of [...element.attributes]) {
				if (/^(_ngcontent|_nghost|ng-reflect|ng-version)/.test(attribute.name)) element.removeAttribute(attribute.name);
				else if (/^(id|for|name|aria-(controls|labelledby|describedby|owns|activedescendant)|data-.*id)$/.test(attribute.name))
					element.setAttribute(attribute.name, attribute.value.replace(/\d+/g, '#'));
			}
		}
		return root.innerHTML.replace(/<!--[^>]*-->/g, '');
	});
// The same as a tree, to tell which attributes the typed code's drawing lacks: a static attribute
// that sets an input is in the DOM when the file draws the story, and not when its typed code does.
type Tree = string | { tag: string; attributes: Record<string, string>; children: Tree[] };
const tree = (frame: Frame) =>
	frame.evaluate(() => {
		const read = (node: Node): any => {
			if (node.nodeType === Node.TEXT_NODE) return node.textContent!.replace(/\s+/g, ' ').trim();
			if (node.nodeType !== Node.ELEMENT_NODE) return '';
			const element = node as Element;
			const attributes: Record<string, string> = {};
			for (const attribute of element.attributes) {
				if (/^(_ngcontent|_nghost|ng-reflect|ng-version)/.test(attribute.name)) continue;
				attributes[attribute.name] = /^(id|for|name|aria-(controls|labelledby|describedby|owns|activedescendant)|data-.*id)$/.test(attribute.name)
					? attribute.value.replace(/\d+/g, '#')
					: attribute.value;
			}
			return { tag: element.tagName, attributes, children: [...element.childNodes].map(read).filter((c) => c !== '') };
		};
		const root = document.querySelector('#storybook-root');
		return root ? read(root) : '';
	}) as Promise<Tree>;
// Whether `after` is `before` with only attributes left out (and text spaced otherwise), and which.
const lacks = (before: Tree, after: Tree, dropped: string[]): boolean => {
	if (typeof before === 'string' || typeof after === 'string') return before === after;
	if (before.tag !== after.tag || before.children.length !== after.children.length) return false;
	for (const [name, value] of Object.entries(after.attributes)) if (before.attributes[name] !== value) return false;
	for (const name of Object.keys(before.attributes)) if (!(name in after.attributes)) dropped.push(`${before.tag.toLowerCase()}[${name}]`);
	return before.children.every((child, i) => lacks(child, after.children[i], dropped));
};
// What a person sees: the story's frame as pixels. Two pictures differ in how many pixels, not
// counting a pixel that differs by a few levels of colour: the anti-aliasing of a rounded border
// differs by one level between two drawings of the same DOM.
const picture = (page: Page) => page.locator('#storybook-preview-iframe').screenshot({ animations: 'allow' });
const pixelsApart = (page: Page, a: Buffer, b: Buffer) =>
	page.evaluate(
		async ([a, b]) => {
			const load = async (data: string) => {
				const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
				const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
				const context = canvas.getContext('2d')!;
				context.drawImage(bitmap, 0, 0);
				return context.getImageData(0, 0, bitmap.width, bitmap.height);
			};
			const [x, y] = [await load(a), await load(b)];
			if (x.width !== y.width || x.height !== y.height) return Infinity;
			let apart = 0;
			for (let i = 0; i < x.data.length; i += 4)
				if (Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2])) > 16) apart++;
			return apart;
		},
		[a.toString('base64'), b.toString('base64')],
	);
const shots = path.join(process.env.HOME!, 'storybook-shots/shadcn-angular-example/typed-back');
fs.mkdirSync(shots, { recursive: true });

const text = (frame: Frame) => frame.evaluate(() => document.querySelector('#storybook-root')?.textContent ?? '');
const codeError = (page: Page) =>
	page
		.locator('[data-testid="story-code"] [role="alert"]')
		.first()
		.innerText({ timeout: 200 })
		.catch(() => undefined);
const until = async (check: () => Promise<boolean>, timeout: number) => {
	const end = Date.now() + timeout;
	while (Date.now() < end) {
		if (await check()) return true;
		await new Promise((resolve) => setTimeout(resolve, 150));
	}
	return false;
};
// the code is shown as the project's Prettier writes it, so it is compared without its whitespace
const normalize = (code: string) => code.replace(/\s+/g, '');

type Result = {
	id: string;
	rendered: boolean;
	shown: boolean;
	readOnly: boolean;
	own?: boolean;
	redraws?: boolean;
	same?: boolean;
	sameUpToSpace?: boolean;
	/** the typed code's drawing differs from the file's only in attributes it lacks (and spaces) */
	sameUpToDropped?: boolean;
	dropped?: string[];
	/** the story moves by itself, so its pictures are not compared */
	animated?: boolean;
	/** how many pixels of the story's frame differ between the file's drawing and the typed code's */
	pixelsApart?: number;
	table?: string;
	helper: boolean;
	outside: string[];
	unknown: string[];
	pipes: string[];
	icons: boolean;
	detail?: string;
};

const browser = await chromium.launch();
const results: Result[] = [];
const queue = [...storyIds];
await Promise.all(
	Array.from({ length: Number(process.env.PAGES ?? 4) }, async () => {
		const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
		// an error of the page, or one Angular logs: what a story draws is not right after either
		let pageError: string | undefined;
		page.on('pageerror', (error) => (pageError ??= error.message));
		page.on('console', (message) => {
			if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) pageError ??= message.text();
		});
		for (let id = queue.shift(); id; id = queue.shift()) {
			pageError = undefined;
			const story = written.get(id);
			const names = story ? outsideNames(story.template) : { reads: [], pipes: [] };
			const result: Result = {
				id,
				rendered: false,
				shown: false,
				readOnly: false,
				helper: story?.helper ?? false,
				outside: names.reads,
				// a name the template reads that the story's props do not hold
				unknown: names.reads.filter((name) => !story?.props.includes(name)),
				pipes: names.pipes,
				icons: !!story?.icons && /<ng-icon\b/.test(story.template),
			};
			results.push(result);
			try {
				await page.goto(`${url}/?path=/story/${id}`);
				const frame = await until(async () => !!page.frame({ url: /iframe\.html/ }), 15_000).then(() => page.frame({ url: /iframe\.html/ })!);
				result.rendered = await frame
					.waitForFunction(
						() => [...document.querySelectorAll('#storybook-root *')].some((e) => e.getBoundingClientRect().width > 1),
						undefined,
						{ timeout: 20_000 },
					)
					.then(() => !pageError, () => false);
				const shown = page.locator('[data-testid="story-code"] pre[role="textbox"]');
				result.shown = await until(async () => !!(await shown.textContent({ timeout: 500 }).catch(() => ''))?.trim(), 30_000);
				if (!result.shown) continue;
				// the code turns typable once the preview says it may be
				result.readOnly = !(await until(async () => (await shown.getAttribute('aria-readonly')) === 'false', 15_000));
				// the element the controls are for, as the page loads
				result.table = await page.evaluate(() => {
					const header = [...document.querySelectorAll('th, [role="columnheader"]')].find((e) => e.textContent?.trim() === 'Control');
					return header?.parentElement?.firstElementChild?.textContent?.trim();
				});
				if (result.readOnly) continue;
				await shown.click();
				const content = page.locator('.cm-content[contenteditable="true"]');
				if (!(await content.waitFor({ timeout: 15_000 }).then(() => true, () => false))) {
					result.readOnly = true;
					result.detail = 'the editor did not turn editable';
					continue;
				}
				// the whole code, which the editor draws only as far as it is in view
				const code = await content.evaluate((element) => (element as any).cmTile?.view?.state.doc.toString() ?? element.innerText);
				result.own = normalize(code) === normalize(story?.template ?? '');
				if (!result.own) {
					const [a, b] = [normalize(code), normalize(story?.template ?? '')];
					let at = 0;
					while (a[at] === b[at]) at++;
					result.detail = `shown ${JSON.stringify(a.slice(Math.max(0, at - 20), at + 50))} ≠ written ${JSON.stringify(b.slice(Math.max(0, at - 20), at + 50))}`;
				}
				// what a story measures settles before it is compared
				await page.waitForTimeout(800);
				const before = await drawn(frame);
				const beforeTree = await tree(frame);
				const beforePicture = await picture(page);
				await page.waitForTimeout(600);
				result.animated = !(await picture(page)).equals(beforePicture);
				await page.keyboard.press('ControlOrMeta+End');
				await page.keyboard.type(' zq', { delay: 40 });
				pageError = undefined;
				result.redraws = await until(async () => (await text(frame)).includes('zq') || !!(await codeError(page)), 8_000);
				// an error under the code can come a moment after the drawing
				await page.waitForTimeout(1_000);
				const error = await codeError(page);
				if (error || pageError) {
					result.redraws = false;
					result.detail = (error ?? pageError)!.split('\n')[0];
				} else if (!(await text(frame)).includes('zq')) {
					result.redraws = false;
					result.detail = 'the story did not draw what was typed';
				}
				if (!result.redraws) continue;
				// Deleting `zq` and not the space before it leaves the code one space longer than the shown
				// code, so the story is drawn from the typed code (typed back to the shown code exactly,
				// Storybook draws the story file again), and Angular drops a space between tags.
				await page.keyboard.press('Escape');
				for (let i = 0; i < 2; i++) await page.keyboard.press('Backspace');
				const typed = await content.evaluate((element) => (element as any).cmTile?.view?.state.doc.toString() ?? element.innerText);
				if (typed !== `${code} `) {
					result.detail = 'the typed code is not the shown code and a space';
					continue;
				}
				await until(async () => !(await text(frame)).includes('zq'), 8_000);
				await page.waitForTimeout(800);
				const after = await drawn(frame);
				const dropped: string[] = [];
				result.sameUpToDropped = lacks(beforeTree, await tree(frame), dropped) && !(await codeError(page)) && !pageError;
				result.dropped = [...new Set(dropped)];
				if (!result.animated) {
					const afterPicture = await picture(page);
					result.pixelsApart = afterPicture.equals(beforePicture) ? 0 : await pixelsApart(page, beforePicture, afterPicture);
					if (!afterPicture.equals(beforePicture)) {
						fs.writeFileSync(path.join(shots, `${id}.file.png`), beforePicture);
						fs.writeFileSync(path.join(shots, `${id}.typed.png`), afterPicture);
					}
				}
				result.same = before === after && !(await codeError(page)) && !pageError;
				// the shown code is Prettier's, which can move a tag's text onto lines of its own
				const edges = (html: string) => html.replace(/>\s+/g, '>').replace(/\s+</g, '<').replace(/\s+/g, ' ');
				result.sameUpToSpace = edges(before) === edges(after) && !(await codeError(page)) && !pageError;
				if (!result.same && !result.detail) {
					let at = 0;
					while (before[at] === after[at]) at++;
					result.detail = `${before.slice(Math.max(0, at - 30), at + 70)} ≠ ${after.slice(Math.max(0, at - 30), at + 70)}`;
				}
			} catch (error) {
				result.detail = `script: ${String(error).split('\n')[0]}`;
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
console.log(`  render: ${count((r) => r.rendered)}`);
console.log(`  show code: ${count((r) => r.shown)}, read-only: ${count((r) => r.shown && r.readOnly)}`);
console.log(`  editable (own template, typed, redrawn, no error): ${count(editable)}, of which helper tags: ${count((r) => !!editable(r) && r.helper)}`);
console.log(
	`  same DOM from their own code, typed (of those that redraw): ${count((r) => r.same)}` +
		`, and up to the spaces at the edges of a tag's text: ${count((r) => r.sameUpToSpace)}`,
);
const dropOnly = (r: Result) => !r.sameUpToSpace && r.sameUpToDropped;
console.log(
	`  of the others, differ only in attributes the typed code's drawing lacks: ${count(dropOnly)}` +
		`, and in anything else: ${count((r) => !!r.redraws && !r.sameUpToSpace && !r.sameUpToDropped)}`,
);
const looked = (r: Result) => r.pixelsApart !== undefined;
console.log(
	`  pictures (story frame, file vs typed code; ${count((r) => !!r.animated)} that move by themselves left out): ` +
		`${count(looked)} compared, ${count((r) => looked(r) && r.pixelsApart! > 0)} look different` +
		` (of the attribute-only ones: ${count((r) => dropOnly(r) && looked(r) && r.pixelsApart! > 0)} of ${count((r) => dropOnly(r) && looked(r))};` +
		` of the same-DOM ones: ${count((r) => !!r.sameUpToSpace && looked(r) && r.pixelsApart! > 0)} of ${count((r) => !!r.sameUpToSpace && looked(r))})`,
);
const droppedNames = new Map<string, number>();
for (const r of results.filter(dropOnly)) for (const name of r.dropped ?? []) droppedNames.set(name, (droppedNames.get(name) ?? 0) + 1);
console.log(`  attributes lacking, by stories: ${[...droppedNames].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([n, c]) => `${n} ${c}`).join(', ')}`);
console.log(
	`  read names nothing on screen explains: ${count((r) => r.outside.length > 0 || r.pipes.length > 0 || r.icons)}` +
		` (props: ${count((r) => r.outside.length > 0)}, pipes: ${count((r) => r.pipes.length > 0)}, icon providers: ${count((r) => r.icons)})`,
);
console.log(`  read a name their props do not hold: ${count((r) => r.unknown.length > 0)}`);
for (const r of results.sort((a, b) => a.id.localeCompare(b.id))) {
	const flags = [
		!r.rendered && 'not rendered',
		r.shown ? (r.readOnly ? 'read-only' : '') : 'no code',
		r.own === false && 'not its own template',
		r.redraws === false && 'no redraw',
		r.same === false &&
			(r.sameUpToSpace ? 'other spaces at the edges of a text' : r.sameUpToDropped ? `lacks ${r.dropped!.join(' ')}` : 'other DOM'),
		r.pixelsApart && `${r.pixelsApart} pixels apart`,
		r.unknown.length > 0 && `reads ${r.unknown.join(', ')}, which no prop holds`,
	].filter(Boolean);
	if (flags.length) console.log(`✗ ${r.id}: ${flags.join(', ')}${r.detail ? ` — ${r.detail.slice(0, 200)}` : ''}`);
}
