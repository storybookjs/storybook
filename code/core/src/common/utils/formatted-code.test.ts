import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { withFormattedCode } from './formatted-code.ts';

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

    const { formatted } = await withFormattedCode(story, storyFile(), 'angular');

    // As wide as 80 columns the code stays as it is printed.
    expect(formatted?.wide).toBeUndefined();
    expect(formatted?.narrow).toEqual([
      '<div>\n  <sb-button\n    label="Save"\n    [primary]="true"',
      { ...hole, text: '\n    size="large"', space: '\n    ' },
      '\n  ></sb-button>\n</div>',
    ]);
  });

  it('leaves a story as it is printed where Prettier cannot read its code', async () => {
    const story = { id: 'button--broken', name: 'Broken', snippet: '<div><span></div>' };
    await expect(withFormattedCode(story, storyFile(), 'angular')).resolves.toBe(story);
  });
});
