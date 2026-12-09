/**
 * Compares the JSDoc of every meta and story with the prose of spartan's docs pages, in a clone of
 * spartan at the commit the README names, and reports the count that match and every exception.
 *
 * The stories were written from the pages by reading their templates with Angular's template
 * parser. This check reads the same pages another way, by their text: it cuts each page's template
 * at its tags with regular expressions, so that a text the stories got wrong does not come out
 * wrong here in the same way.
 *
 * Usage: yarn check-texts <spartan>/apps/app/src/app/pages/(components)/components
 */
import fs from 'node:fs';
import path from 'node:path';

import { storyNameFromExport } from 'storybook/internal/csf';
import ts from 'typescript';

const pagesDir = process.argv[2];
if (!pagesDir) throw new Error('Usage: yarn check-texts <spartan>/apps/app/src/app/pages/(components)/components');
const storiesDir = path.join(import.meta.dirname, '../src/stories');

// Text as a reader sees it, with where its links lead: entities decoded, markdown marks gone,
// whitespace as one space.
const plain = (text: string) =>
	text
		.replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1 ($2)')
		.replace(/[`*]/g, '')
		.replace(/&#64;/g, '@')
		.replace(/&lbrace;/g, '{')
		.replace(/&rbrace;/g, '}')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#123;/g, '{')
		.replace(/&#125;/g, '}')
		.replace(/&amp;/g, '&')
		.replace(/\s+/g, ' ')
		.trim();

type DocsSection = { heading?: string; text: string[]; previews: number };

// A page's template, cut at its tags: headings start a section, a paragraph or a list item adds to
// it, and a preview of an example closes it.
function readPage(file: string) {
	const source = fs.readFileSync(file, 'utf8');
	const template = /template: `([\s\S]*?)`,\n\}\)/.exec(source)?.[1] ?? '';
	const lead = /<spartan-section-intro[^>]*\blead="([^"]*)"/.exec(template)?.[1] ?? '';
	const name = /<spartan-section-intro[^>]*\bname="([^"]*)"/.exec(template)?.[1] ?? '';
	const sections: DocsSection[] = [];
	const intro: string[] = [];
	let current: DocsSection | undefined;
	const pending: string[] = [];
	const tokens = template.matchAll(
		/<(h3|h4|spartan-section-sub-heading)\b[^>]*>([\s\S]*?)<\/\1>|<spartan-header-rtl\s*\/>|<(p|li)\b[^>]*>([\s\S]*?)<\/\3>|<div[^>]*\b(?:firstTab|spartanCodePreview|spartanRtlCodePreview)\b[^>]*>|<spartan-sidebar-preview\b[^>]*\bcaption=/g,
	);
	for (const token of tokens) {
		const [all, headingTag, headingText, blockTag, blockText] = token;
		if (headingTag && (headingTag !== 'h3' && headingTag !== 'h4' ? true : /spartanH\d/.test(all))) {
			if (current) current.text.push(...pending.splice(0));
			current = { heading: plain(headingText.replace(/<[^>]+>/g, ' ')), text: [], previews: 0 };
			sections.push(current);
		} else if (all.startsWith('<spartan-header-rtl')) {
			if (current) current.text.push(...pending.splice(0));
			current = { heading: 'RTL', text: [], previews: 0 };
			sections.push(current);
		} else if (blockTag) {
			// a paragraph's text is its words without tags, and a link of the docs app leads to
			// spartan's site
			const linked = blockText.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/g, (_all, attributes: string, inner: string) => {
				const read = (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1];
				let target = read('href') ?? read('routerLink');
				if (target === '.') target = `/components/${path.basename(path.dirname(file)).slice(1, -1)}`;
				if (target?.startsWith('/')) target = `https://www.spartan.ng${target}`;
				if (target && read('fragment')) target += `#${read('fragment')}`;
				return target ? `[${inner}](${target})` : inner;
			});
			const text = plain(linked.replace(/<[^>]+>/g, ' '));
			if (!text) continue;
			// the text above the page's first heading is the component's; text after an example is
			// the next example's under the same heading, or else the heading's
			if (!sections.some((section) => section.heading)) intro.push(text);
			else if (current!.previews) pending.push(text);
			else current!.text.push(text);
		} else {
			if (!current || current.previews) {
				current = { text: pending.splice(0), previews: 0 };
				sections.push(current);
			}
			current.previews++;
		}
	}
	if (current) current.text.push(...pending.splice(0));
	return { name, lead: plain(lead), intro, sections: sections.filter((s) => s.previews) };
}

// The JSDoc of the meta and of each story, by the name the story shows.
function readStories(file: string) {
	const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
	// a list item of the JSDoc starts its line with a mark the docs draw as a bullet
	const docOf = (node: ts.Node) =>
		ts
			.getJSDocCommentsAndTags(node)
			.map((doc) => (typeof doc.comment === 'string' ? doc.comment : (doc.comment?.map((c) => c.text).join('') ?? '')))
			.join(' ');
	let metaDoc = '';
	const stories: { name: string; doc: string }[] = [];
	for (const statement of source.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		const declaration = statement.declarationList.declarations[0];
		const name = (declaration.name as ts.Identifier).text;
		if (name === 'meta') metaDoc = docOf(statement);
		else if (statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
			// a story is the function itself, so Storybook names it by its export
			const shown = storyNameFromExport(name);
			stories.push({ name: shown, doc: docOf(statement) });
		}
	}
	return { metaDoc: plain(metaDoc), stories: stories.map((s) => ({ ...s, doc: s.doc.replace(/^\s*(-|\d+\.)\s+/gm, '') })) };
}

let matched = 0;
let total = 0;
const exceptions: string[] = [];
const check = (where: string, story: string, docs: string) => {
	total++;
	if (story === docs) matched++;
	else exceptions.push(`${where}\n    story: ${story || '(none)'}\n    docs:  ${docs || '(none)'}`);
};

for (const dir of fs.readdirSync(pagesDir).filter((d) => d.startsWith('(')).sort()) {
	const slug = dir.slice(1, -1);
	const pageFile = path.join(pagesDir, dir, `${slug}.page.ts`);
	const storyFile = path.join(storiesDir, `${slug}.stories.ts`);
	if (!fs.existsSync(pageFile)) continue;
	if (!fs.existsSync(storyFile)) {
		exceptions.push(`${slug}: no story file`);
		continue;
	}
	const page = readPage(pageFile);
	const { metaDoc, stories } = readStories(storyFile);
	check(`${slug} meta`, metaDoc, plain([page.lead, ...page.intro].join(' ')));
	// The stories follow the page's sections in order; an RTL section has no story.
	const sections = page.sections.filter((s) => s.heading !== 'RTL');
	let at = 0;
	for (const section of sections) {
		for (let i = 0; i < section.previews; i++) {
			const story = stories[at++];
			if (!story) {
				exceptions.push(`${slug}: no story for the example under ${section.heading ?? '(no heading)'}`);
				continue;
			}
			// the first example under a heading carries its text; a story shows the heading's name
			// the export spells the heading in the letters a name of JavaScript has
			const letters = (text: string) => text.toLowerCase().replace(/[^a-z\d]/g, '');
			if (section.heading && i === 0 && letters(story.name) !== letters(section.heading))
				exceptions.push(`${slug}: the story ${story.name} stands where the docs say ${section.heading}`);
			check(`${slug} ${story.name}`, plain(story.doc), i === 0 ? section.text.join(' ') : '');
		}
	}
	if (at !== stories.length) exceptions.push(`${slug}: ${stories.length - at} stories more than the page shows`);
}

// What the README says differs on purpose.
const known: Record<string, string> = {
	'avatar: the story Ng Optimized Image Example stands where the docs say NgOptimizedImage':
		'an export cannot have the name of the directive its file imports',
};
console.log(`${matched}/${total} texts match the docs`);
for (const exception of exceptions) console.log(known[exception] ? `· ${exception} (${known[exception]})` : `✗ ${exception}`);
process.exitCode = exceptions.some((exception) => !known[exception]) ? 1 : 0;
