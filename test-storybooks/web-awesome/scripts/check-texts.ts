// Compares the JSDoc of every meta and story with the prose of Web Awesome's docs pages, in a clone
// of Web Awesome at the tag the README names, and reports the count that match and every exception.
//
// The stories were written from the pages by walking their lines. This check reads the same pages
// another way: it cuts each page's text at its headings and its code blocks with regular
// expressions, so that a text the stories got wrong does not come out wrong here in the same way.
// A meta's text is the component's summary in the package's Custom Elements Manifest, as the docs
// page shows it, and the page's text above its first heading.
//
// Usage: yarn check-texts <webawesome>/packages/webawesome/docs
import fs from 'node:fs';
import path from 'node:path';

const docsDir = process.argv[2];
if (!docsDir) throw new Error('Usage: yarn check-texts <webawesome>/packages/webawesome/docs');
const storiesDir = path.join(import.meta.dirname, '../src/stories');
const site = JSON.parse(fs.readFileSync(path.join(docsDir, '_data/site.json'), 'utf8'));
const manifest = JSON.parse(
  fs.readFileSync(
    path.join(import.meta.dirname, '../node_modules/@awesome.me/webawesome/dist/custom-elements.json'),
    'utf8',
  ),
);
const summaries = new Map<string, string>(
  manifest.modules
    .flatMap((module: { declarations?: { tagName?: string; summary?: string }[] }) => module.declarations ?? [])
    .filter((declaration: { tagName?: string }) => declaration.tagName)
    .map((declaration: { tagName: string; summary?: string }) => [declaration.tagName, declaration.summary ?? '']),
);

// Text as a reader sees it: the site's names filled in, links without the docs site's address,
// markdown marks gone, whitespace as one space.
const plain = (text: string) =>
  text
    // a callout, `:::info` up to `:::`, read as its kind and its text, as a quote of the stories is
    .replace(/^:::(\w+)$/gm, (_, kind: string) => `${kind[0].toUpperCase()}${kind.slice(1)}:`)
    .replace(/^:::$/gm, '')
    .replace(/^> /gm, '')
    .replace(/\{\{\s*site\.([\w.]+)\s*\}\}/g, (_, key: string) =>
      key.split('.').reduce((value, part) => value?.[part], site),
    )
    // html blocks are widgets of the docs page; other html reads as its text
    .replace(/^<(table|div)\b[\s\S]*?^<\/\1>[ \t]*$/gm, '')
    .replace(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, '[$2]($1)')
    .replace(/<wa-icon\b[^>]*\blabel="([^"]*)"[^>]*><\/wa-icon>/g, '$1')
    .replace(/<br\s*\/?>/g, ' ')
    .replace(/<\/?(strong|em|code|kbd|span|wa-badge)\b[^>]*>/g, '')
    .replace(/\]\(https:\/\/webawesome\.com/g, '](')
    .replace(/\]\(\/docs\/components\/[\w-]+#/g, '](#')
    .replace(/\*\\\//g, '*/')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

// The examples of a page in order, each with the text above it under its heading.
function readPage(file: string) {
  // A `{# #}` comment of the page's templates is not on the page.
  const body = fs
    .readFileSync(file, 'utf8')
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/\{#[\s\S]*?#\}/g, '');
  const firstHeading = body.search(/^#{2,4} /m);
  const sections = body.split(/^(?=#{2,4} )/m);
  const examples: { heading?: string; text: string }[] = [];
  let lead = '';
  for (const section of sections) {
    const heading = /^#{2,4} (.+)$/m.exec(section)?.[1].trim();
    const content = heading ? section.slice(section.indexOf('\n') + 1) : section;
    const parts = content.split(/^```html \{\.example[^}]*\}\n[\s\S]*?^```$/m);
    const kinds = [...content.matchAll(/^```html \{(\.example[^}]*)\}$/gm)].map(match => match[1]);
    // The text above the first heading is the meta's; its examples have none of their own.
    if (!heading && firstHeading !== 0) lead = parts.join('\n');
    if (heading === 'Examples') continue;
    kinds.forEach((kind, i) => {
      if (kind.includes('anatomy-only')) return;
      examples.push({ heading, text: heading ? parts[i] : '' });
    });
    // The text after a section's last example is that example's too.
    if (heading && kinds.length > 0 && examples.at(-1)?.heading === heading)
      examples.at(-1)!.text += `\n${parts[kinds.length]}`;
  }
  return { lead, examples };
}

// The JSDoc above the meta and above each story of a story file, in order.
function readStories(file: string) {
  const source = fs.readFileSync(file, 'utf8');
  const doc = (comment?: string) =>
    (comment ?? '')
      .replace(/^\/\*\*|\*\/$/g, '')
      .split('\n')
      .map(line => line.replace(/^\s*\* ?/, ''))
      .join('\n');
  const meta = /(\/\*\*[\s\S]*?\*\/)?\nconst meta = /.exec(source);
  const stories = [...source.matchAll(/(\/\*\*(?:(?!\*\/)[\s\S])*\*\/)?\nexport const (\w+) = meta\.story/g)].map(
    match => ({
      name: match[2],
      text: doc(match[1]),
    }),
  );
  return { meta: doc(meta?.[1]), stories };
}

let total = 0;
let matched = 0;
const exceptions: string[] = [];
for (const file of fs
  .readdirSync(path.join(docsDir, 'docs/components'))
  .filter(name => name.endsWith('.md'))
  .sort()) {
  const slug = file.replace(/\.md$/, '');
  const storyFile = path.join(storiesDir, `${slug}.stories.ts`);
  if (!fs.existsSync(storyFile)) {
    exceptions.push(`${slug}: no story file`);
    continue;
  }
  const page = readPage(path.join(docsDir, 'docs/components', file));
  const stories = readStories(storyFile);
  const metaText = [summaries.get(`wa-${slug}`) ?? '', page.lead].map(plain).filter(Boolean).join(' ');
  total++;
  if (plain(stories.meta) === metaText) matched++;
  else
    exceptions.push(
      `${slug} (meta): ${JSON.stringify(plain(stories.meta).slice(0, 120))} ≠ ${JSON.stringify(metaText.slice(0, 120))}`,
    );
  if (page.examples.length !== stories.stories.length) {
    exceptions.push(`${slug}: ${page.examples.length} examples on the page, ${stories.stories.length} stories`);
  }
  page.examples.forEach((example, i) => {
    const story = stories.stories[i];
    total++;
    if (story && plain(story.text) === plain(example.text)) matched++;
    else
      exceptions.push(
        `${slug} ${story?.name ?? `#${i + 1}`} (${example.heading ?? 'no heading'}): ${JSON.stringify(plain(story?.text ?? '').slice(0, 100))} ≠ ${JSON.stringify(plain(example.text).slice(0, 100))}`,
      );
  });
}
console.log(`${matched}/${total} texts match`);
for (const exception of exceptions) console.log(`✗ ${exception}`);
process.exitCode = matched === total ? 0 : 1;
