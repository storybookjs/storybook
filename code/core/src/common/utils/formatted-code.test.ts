import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  type PrintHole,
  type SnippetTemplate,
  fillTemplate,
} from '../../docs-tools/snippetTemplate.ts';
import { readMarkup, withFormattedCode } from './formatted-code.ts';

let root: string;

// Prettier and its config are resolved from the project on disk, which memfs cannot serve.
const storyFile = () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'storybook-formatted-')));
  mkdirSync(join(root, 'node_modules'));
  symlinkSync(
    dirname(createRequire(import.meta.url).resolve('prettier/package.json')),
    join(root, 'node_modules', 'prettier')
  );
  writeFileSync(join(root, '.prettierrc'), '{}');
  return join(root, 'Button.stories.ts');
};

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('withFormattedCode', () => {
  it('writes the code of a template with the holes the controls fill', async () => {
    const head = "import { ButtonComponent } from './button';\n\n";
    const code = `<div><sb-button label="Save" [primary]="true" size="large"></sb-button></div>`;
    // A hole that takes a space holds it, so that a control that clears it leaves no gap.
    const hole = { kind: 'prop' as const, arg: 'size', text: ' size="large"', space: ' ' };
    const at = code.indexOf(' size');
    const story = {
      id: 'button--save',
      name: 'Save',
      snippet: head + code,
      markupRange: { start: head.length, end: head.length + code.length },
      template: [head + code.slice(0, at), hole, code.slice(at + hole.text.length)],
    };

    const { markup, narrow } = await withFormattedCode(story, storyFile(), 'angular');

    // As wide as 80 columns the code stays as it is printed.
    expect(markup).toEqual([code.slice(0, at), hole, code.slice(at + hole.text.length)]);
    expect(narrow).toEqual([
      '<div>\n  <sb-button\n    label="Save"\n    [primary]="true"',
      { ...hole, text: '\n    size="large"', space: '\n    ' },
      '\n  ></sb-button>\n</div>',
    ]);
  });

  it('writes a trailing comma into an Angular expression only where the template has one', async () => {
    const shown = async (code: string) => {
      const story = {
        id: 'menu--context',
        name: 'Context',
        snippet: code,
        markupRange: { start: 0, end: code.length },
        template: [code],
      };
      return (await withFormattedCode(story, storyFile(), 'angular')).markup;
    };
    const long = `$implicit: { data: 'Context Window Full', more: 'and a little more text' }`;

    const written = (comma: string) =>
      `<button\n  [data]="{\n    ${long}${comma}\n  }"\n>\n  Open\n</button>`;

    expect(await shown(`<button [data]="{ ${long} }">Open</button>`)).toEqual([written('')]);
    // As Prettier writes a template it formats, in a component's decorator.
    expect(await shown(written(','))).toEqual([written(',')]);
  });

  it('writes markup that stands on lines of its own without their indent, and fills as it reads', async () => {
    const snippet = 'const Primary = () => (\n  <Button\n    label="hi"\n  />\n);';
    const hole = { kind: 'attr', arg: 'label', text: '\n    label="hi"', space: '\n    ' };
    const story = {
      id: 'button--primary',
      name: 'Primary',
      snippet,
      markupRange: { start: snippet.indexOf('<Button'), end: snippet.indexOf('\n);') },
      template: ['const Primary = () => (\n  <Button', hole, '\n  />\n);'],
    };

    const { markup, narrow } = await withFormattedCode(story, storyFile(), 'tsx');

    const print: PrintHole = (_, value) => (value === undefined ? '' : `label="${value}"`);
    expect(fillTemplate(markup as SnippetTemplate, { args: { label: 'Go' } }, print)).toBe(
      '<Button label="Go" />'
    );
    expect(fillTemplate(markup as SnippetTemplate, { args: {}, unset: ['label'] }, print)).toBe(
      '<Button />'
    );
    expect(narrow).toBeUndefined();
  });

  it('writes code that follows no args for a template that does not print the snippet', async () => {
    const story = {
      id: 'button--primary',
      name: 'Primary',
      snippet: '<Button label="hi" />',
      template: ['<Button ', { kind: 'attr', arg: 'label', text: 'label="hey"' }, ' />'],
    };
    const { markup } = await withFormattedCode(story, storyFile(), 'tsx');
    expect(markup).toBe('<Button label="hi" />');
  });

  it('follows the args where Prettier cannot read the code, also through a hole of only spaces', async () => {
    const template = ['<div><span>', { kind: 'text', arg: 'label', text: ' ' }, '</div>'];
    const story = { id: 'a--b', name: 'B', snippet: '<div><span> </div>', template };
    const { markup } = await withFormattedCode(story, storyFile(), 'angular');
    expect(markup).toEqual(template);
  });

  it('makes all of the snippet the markup where its range cuts through a hole', async () => {
    const snippet = 'const Primary = () => <Button label="Hi" />;';
    const hole = { kind: 'attr', arg: 'label', text: 'label="Hi"' };
    const story = {
      id: 'button--primary',
      name: 'Primary',
      snippet,
      markupRange: { start: snippet.indexOf('="Hi"'), end: snippet.length - 1 },
      template: ['const Primary = () => <Button ', hole, ' />;'],
    };
    const { markup } = await withFormattedCode(story, storyFile(), 'tsx');
    expect(markup).toEqual(['const Primary = () => <Button ', hole, ' />']);
  });

  it('shows the code of a story as it is printed where Prettier cannot read it', async () => {
    const story = { id: 'button--broken', name: 'Broken', snippet: '<div><span></div>' };
    await expect(withFormattedCode(story, storyFile(), 'angular')).resolves.toEqual({
      ...story,
      markup: '<div><span></div>',
    });
  });
});

describe('readMarkup', () => {
  const markupOf = (code: string, markup: string, templateLiteral?: boolean) => {
    const start = code.indexOf(markup);
    const range = {
      start,
      end: start + markup.length,
      ...(templateLiteral && { templateLiteral }),
    };
    return readMarkup(markup, code, range);
  };

  it('takes the indent of the line it starts on off every other line', () => {
    const jsx = '<Button\n    label="hi"\n  />';
    expect(markupOf(`const Primary = () => (\n  ${jsx}\n);`, jsx)).toBe(
      '<Button\n  label="hi"\n/>'
    );
  });

  it('keeps the lines of a string that starts on the line of the declaration', () => {
    const jsx = '<Button>{`line one\n  line two`}</Button>';
    expect(markupOf(`const Primary = () => ${jsx};`, jsx)).toBe(jsx);
  });

  it('takes off no more than the indent a line has', () => {
    const template = '<a>\n    <b />\n\n </a>';
    expect(markupOf(`<template>\n  ${template}\n</template>`, template)).toBe(
      '<a>\n  <b />\n\n</a>'
    );
  });

  it('is the text a template literal holds, for markup that stands in one', () => {
    const template = '<input pattern="\\\\d{3}" [label]="\\`x\\`" hint="\\${y}" />';
    expect(markupOf(`  template: \`${template}\`,`, template, true)).toBe(
      '<input pattern="\\d{3}" [label]="`x`" hint="${y}" />'
    );
  });
});
