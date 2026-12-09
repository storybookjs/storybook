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

import ts from 'typescript';

const pagesDir = process.argv[2];
if (!pagesDir) throw new Error('Usage: yarn check-texts <spartan>/apps/app/src/app/pages/(components)/components');
const storiesDir = path.join(import.meta.dirname, '../src/stories');

// Text as a reader sees it: entities decoded, markdown marks gone, whitespace as one space.
const plain = (text: string) =>
	text
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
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
	const tokens = template.matchAll(
		/<(h3|h4|spartan-section-sub-heading)\b[^>]*>([\s\S]*?)<\/\1>|<spartan-header-rtl\s*\/>|<(p|li)\b[^>]*>([\s\S]*?)<\/\3>|<div[^>]*\b(?:firstTab|spartanCodePreview|spartanRtlCodePreview)\b[^>]*>|<spartan-sidebar-preview\b[^>]*\bcaption=/g,
	);
	for (const token of tokens) {
		const [all, headingTag, headingText, blockTag, blockText] = token;
		if (headingTag && (headingTag !== 'h3' && headingTag !== 'h4' ? true : /spartanH\d/.test(all))) {
			current = { heading: plain(headingText.replace(/<[^>]+>/g, ' ')), text: [], previews: 0 };
			sections.push(current);
		} else if (all.startsWith('<spartan-header-rtl')) {
			current = { heading: 'RTL', text: [], previews: 0 };
			sections.push(current);
		} else if (blockTag) {
			// a list inside a paragraph is not; a paragraph's text is its words without tags
			const text = plain(blockText.replace(/<[^>]+>/g, ' '));
			if (!text) continue;
			// the text above the page's first heading is the component's
			if (sections.some((section) => section.heading)) current!.text.push(text);
			else intro.push(text);
		} else {
			if (!current || current.previews) {
				current = { text: [], previews: 0 };
				sections.push(current);
			}
			current.previews++;
		}
	}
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
			const call = declaration.initializer as ts.CallExpression;
			const options = call.arguments[0] as ts.ObjectLiteralExpression;
			const nameProp = options.properties.find(
				(p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && (p.name as ts.Identifier).text === 'name',
			);
			const shown = nameProp
				? (nameProp.initializer as ts.StringLiteral).text
				: name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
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
			if (section.heading && i === 0 && story.name.toLowerCase() !== section.heading.toLowerCase())
				exceptions.push(`${slug}: the story ${story.name} stands where the docs say ${section.heading}`);
			check(`${slug} ${story.name}`, plain(story.doc), i === 0 ? section.text.join(' ') : '');
		}
	}
	if (at !== stories.length) exceptions.push(`${slug}: ${stories.length - at} stories more than the page shows`);
}

console.log(`${matched}/${total} texts match the docs`);
for (const exception of exceptions) console.log(`✗ ${exception}`);
process.exitCode = exceptions.length ? 1 : 0;
