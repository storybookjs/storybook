import type { Args, IndexEntry } from 'storybook/internal/types';

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { type SnippetTemplate, argChanges, fillTemplate } from 'storybook/internal/docs-tools';

import { printHole } from '../docs/print-hole.ts';
import type { HtmlSnippetTemplate } from '../snippet-holes.ts';
import { buildStoryDocsPayload } from './build-story-docs.ts';

const entry: IndexEntry = {
  id: 'example-card--primary',
  name: 'Primary',
  title: 'Example/Card',
  type: 'story',
  subtype: 'story',
  importPath: 'input.stories.ts',
};

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const firstStory = async (source: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'html-story-docs-'));
  dirs.push(dir);
  const storyPath = join(dir, 'input.stories.ts');
  writeFileSync(storyPath, source);
  const result = await buildStoryDocsPayload(
    { entry: { ...entry, importPath: storyPath } },
    (path) => path
  );
  return Object.values(result!.stories)[0];
};

const fill = (template: SnippetTemplate | string | undefined, initialArgs: Args, changed: Args) =>
  fillTemplate(
    template as HtmlSnippetTemplate,
    argChanges({ initialArgs, unmappedArgs: { ...initialArgs, ...changed } }),
    printHole
  );

describe('buildStoryDocsPayload', () => {
  it('shows a render that returns a template literal as the html it draws, which follows the args', async () => {
    const story = await firstStory(`
      export default {
        render: ({ title, tone }) => \`
          <article data-tone="\${tone}">
            <h2>\${title}</h2>
          </article>
        \`,
      };
      export const Primary = { args: { title: 'A \`b\` \${c}', tone: 'info' } };
    `);
    const initialArgs = { title: 'A `b` ${c}', tone: 'info' };
    expect(fill(story.markup, initialArgs, {})).toBe(
      ['<article data-tone="info">', '  <h2>A `b` ${c}</h2>', '</article>'].join('\n')
    );
    expect(fill(story.markup, initialArgs, { title: 'Hi `x`', tone: undefined })).toBe(
      ['<article data-tone="undefined">', '  <h2>Hi `x`</h2>', '</article>'].join('\n')
    );
  });

  it('shows the code of a render that reads an arg in a `${}` with more than it, or builds an element', async () => {
    const story = await firstStory(`
      export default {
        render: ({ label, start }) => {
          const button = document.createElement('button');
          let count = start;
          button.textContent = \`\${label}: \${count}\`;
          button.addEventListener('click', () => {
            count += 1;
          });
          return button;
        },
      };
      export const Primary = { args: { label: 'Clicked', start: 0 } };
    `);
    expect(fill(story.markup, { label: 'Clicked', start: 0 }, { start: 5 })).toBe(
      [
        '() => {',
        "  const button = document.createElement('button');",
        '  let count = 5;',
        "  button.textContent = `${'Clicked'}: ${count}`;",
        "  button.addEventListener('click', () => {",
        '    count += 1;',
        '  });',
        '  return button;',
        '}',
      ].join('\n')
    );
  });

  it('shows the code of a template literal that does not start with a tag, or escapes more', async () => {
    const story = await firstStory(`
      export default { render: ({ name }) => \`Hello \${name}\` };
      export const Primary = { args: { name: 'World' } };
    `);
    expect(fill(story.markup, { name: 'World' }, { name: 'Ann' })).toBe("`Hello ${'Ann'}`");
    const escaped = await firstStory(`
      export default { render: () => \`<p>caf\\u00e9</p>\` };
      export const Primary = {};
    `);
    expect(fill(escaped.markup, {}, {})).toBe('`<p>caf\\u00e9</p>`');
    const dollar = await firstStory(`
      export default { render: () => \`<p>\\$5 C:\\\\new</p>\` };
      export const Primary = {};
    `);
    expect(fill(dollar.markup, {}, {})).toBe('`<p>\\$5 C:\\\\new</p>`');
    const backslash = await firstStory(`
      export default { render: () => \`<p>C:\\\\new \\\`x\\\`</p>\` };
      export const Primary = {};
    `);
    expect(fill(backslash.markup, {}, {})).toBe('<p>C:\\new `x`</p>');
  });

  it('shows the code of a template literal that holds the args as a whole', async () => {
    const story = await firstStory(`
      export default { render: (args) => \`<pre>\${args}</pre>\` };
      export const Primary = { args: { label: 'Go' } };
    `);
    expect(fill(story.markup, { label: 'Go' }, {})).toBe("`<pre>${{ label: 'Go' }}</pre>`");
  });

  it('shows the args a render reads as a whole as an object, which follows them', async () => {
    const story = await firstStory(`
      import { fn } from 'storybook/test';
      import { createButton } from './Button';
      export default { render: (args) => createButton(args), args: { onClick: fn() } };
      export const Primary = { args: { label: 'Go', primary: true } };
    `);
    const initialArgs = { onClick: () => {}, label: 'Go', primary: true };
    expect(fill(story.markup, initialArgs, {})).toBe(
      "createButton({ onClick: fn(), label: 'Go', primary: true })"
    );
    expect(fill(story.markup, initialArgs, { label: 'Hi', size: 'large' })).toBe(
      "createButton({ onClick: fn(), label: 'Hi', primary: true, size: 'large' })"
    );
  });

  it('shows the code a story authors as it is, and says when a story has no render of its own', async () => {
    const authored = await firstStory(`
      export default { render: () => '<p>Hi</p>' };
      export const Primary = { parameters: { docs: { source: { code: '<b>Mine</b>' } } } };
    `);
    expect(authored.snippet).toBe('<b>Mine</b>');
    const missing = await firstStory(`
      export default { component: '<p>{{label}}</p>' };
      export const Primary = { args: { label: 'Go' } };
    `);
    expect(missing).toMatchObject({ warning: expect.stringContaining('no render function') });
  });
});
