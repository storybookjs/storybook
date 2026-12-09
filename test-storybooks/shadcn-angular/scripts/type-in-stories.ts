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
 * - whether the story draws the same DOM from its own code, given back by typing;
 * - which element the controls are for when the page loads;
 * - which names the template reads that its code does not show: values and functions of the
 *   story's `props`, pipes, and providers of `moduleMetadata` (read from the story file).
 *
 * Usage: yarn type-in-stories [story id filter]   (after `yarn build-storybook`, or with
 * STORYBOOK_URL of a running one). Writes the results to type-in-stories.json.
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

// The names a template reads from outside it: a read whose name the template does not declare.
function outsideNames(template: string) {
	const reads = new Set<string>();
	const pipes = new Set<string>();
	const parsed = ng.parseTemplate(template, 'story.html');
	const declared = new Set<string>();
	const visitExpression = (ast: ng.AST | undefined) => {
		if (!ast) return;
		if (ast instanceof ng.ASTWithSource) return visitExpression(ast.ast);
		if ((ast instanceof ng.PropertyRead || ast instanceof ng.Call) && 'receiver' in ast) {
			const receiver = (ast as ng.PropertyRead).receiver;
			if (ast instanceof ng.PropertyRead && receiver instanceof ng.ImplicitReceiver && !(receiver instanceof ng.ThisReceiver))
				reads.add(ast.name);
		}
		if (ast instanceof ng.BindingPipe) pipes.add(ast.name);
		for (const key of Object.keys(ast)) {
			const child = (ast as any)[key];
			if (child instanceof ng.AST) visitExpression(child);
			else if (Array.isArray(child)) for (const c of child) if (c instanceof ng.AST) visitExpression(c);
		}
	};
	const visit = (node: any) => {
		if (!node) return;
		if (node instanceof ng.TmplAstBoundText) visitExpression(node.value);
		if (node instanceof ng.TmplAstElement || node instanceof ng.TmplAstTemplate) {
			for (const input of node.inputs) visitExpression(input.value);
			for (const output of node.outputs) visitExpression(output.handler);
			for (const ref of node.references) declared.add(ref.name);
			if (node instanceof ng.TmplAstTemplate) {
				for (const v of node.variables) declared.add(v.name);
				for (const a of node.templateAttrs) if ('value' in a && a.value instanceof ng.AST) visitExpression(a.value);
			}
		}
		if (node instanceof ng.TmplAstForLoopBlock) {
			visitExpression(node.expression);
			declared.add(node.item.name);
			for (const v of node.contextVariables) declared.add(v.name);
		}
		if (node instanceof ng.TmplAstIfBlock) for (const b of node.branches) {
			visitExpression(b.expression ?? undefined);
			if (b.expressionAlias) declared.add(b.expressionAlias.name);
		}
		if (node instanceof ng.TmplAstSwitchBlock) {
			visitExpression(node.expression);
			for (const c of node.cases) visitExpression(c.expression ?? undefined);
		}
		if (node instanceof ng.TmplAstLetDeclaration) {
			declared.add(node.name);
			visitExpression(node.value);
		}
		for (const key of ['children', 'branches', 'cases']) for (const child of node[key] ?? []) visit(child);
		if (node.empty) visit(node.empty);
	};
	parsed.nodes.forEach(visit);
	return { reads: [...reads].filter((r) => !declared.has(r) && !r.startsWith('$')), pipes: [...pipes] };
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
	table?: string;
	helper: boolean;
	outside: string[];
	pipes: string[];
	icons: boolean;
	detail?: string;
};

const browser = await chromium.launch();
const results: Result[] = [];
const queue = [...storyIds];
await Promise.all(
	Array.from({ length: 6 }, async () => {
		const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
		let pageError: string | undefined;
		page.on('pageerror', (error) => (pageError ??= error.message));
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
				await page.keyboard.press('ControlOrMeta+End');
				await page.keyboard.type(' zq', { delay: 40 });
				result.redraws = await until(async () => (await text(frame)).includes('zq'), 8_000);
				const error = await codeError(page);
				if (error || pageError) {
					result.redraws = false;
					result.detail = (error ?? pageError)!.split('\n')[0];
				} else if (!result.redraws) result.detail = 'the story did not draw what was typed';
				await page.keyboard.press('Escape');
				for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
				await until(async () => !(await text(frame)).includes('zq'), 8_000);
				await page.waitForTimeout(800);
				const after = await drawn(frame);
				result.same = before === after;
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
console.log(`  same DOM from their own code: ${count((r) => r.same)}`);
console.log(
	`  read names nothing on screen explains: ${count((r) => r.outside.length > 0 || r.pipes.length > 0 || r.icons)}` +
		` (props: ${count((r) => r.outside.length > 0)}, pipes: ${count((r) => r.pipes.length > 0)}, icon providers: ${count((r) => r.icons)})`,
);
for (const r of results.sort((a, b) => a.id.localeCompare(b.id))) {
	const flags = [
		!r.rendered && 'not rendered',
		r.shown ? (r.readOnly ? 'read-only' : '') : 'no code',
		r.own === false && 'not its own template',
		r.redraws === false && 'no redraw',
		r.same === false && 'other DOM',
	].filter(Boolean);
	if (flags.length) console.log(`✗ ${r.id}: ${flags.join(', ')}${r.detail ? ` — ${r.detail.slice(0, 200)}` : ''}`);
}
