import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { formatCode, formatExistingFile, formatFileContent } from './formatter.ts';

let root: string;

// The function resolves Prettier and its config from the project on disk, which memfs cannot serve.
const createProject = (files: Record<string, string>) => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'storybook-format-')));
  mkdirSync(join(root, 'node_modules'));
  symlinkSync(
    dirname(createRequire(import.meta.url).resolve('prettier/package.json')),
    join(root, 'node_modules', 'prettier')
  );
  for (const [file, content] of Object.entries(files)) {
    writeFileSync(join(root, file), content);
  }
  return join(root, 'main.ts');
};

const edited =
  "import type { StorybookConfig } from '@storybook/vue3-vite'\nexport default { addons: ['a','b'] }\n";

describe('formatExistingFile', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  it('formats with the project Prettier config', async () => {
    const file = createProject({ '.prettierrc': '{ "singleQuote": true }' });

    await expect(formatExistingFile(file, edited)).resolves.toBe(
      "import type { StorybookConfig } from '@storybook/vue3-vite';\nexport default { addons: ['a', 'b'] };\n"
    );
  });

  it('uses a CommonJS Prettier whose API Node only exposes as the default export', async () => {
    const file = createProject({ '.prettierrc': '{}' });
    const stub = join(root, 'node_modules', 'cjs-prettier');
    mkdirSync(stub);
    writeFileSync(join(stub, 'package.json'), '{ "name": "prettier", "main": "index.cjs" }');
    writeFileSync(
      join(stub, 'index.cjs'),
      "const api = { resolveConfig: async () => ({}), format: async (code) => 'formatted:' + code };\nmodule.exports = api;\n"
    );
    rmSync(join(root, 'node_modules', 'prettier'));
    symlinkSync(stub, join(root, 'node_modules', 'prettier'));

    // Vitest's module interop exposes CommonJS exports as named exports, which Node does not.
    const formatInNode = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { formatExistingFile } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, 'formatter.ts')).href)});
         process.stdout.write(await formatExistingFile(${JSON.stringify(file)}, ${JSON.stringify(edited)}));`,
      ],
      { encoding: 'utf8' }
    );

    expect(formatInNode).toBe(`formatted:${edited}`);
  });

  it('accepts a path relative to the working directory, as a relative --config-dir gives it', async () => {
    const file = createProject({ '.prettierrc': '{ "singleQuote": true }' });
    vi.spyOn(process, 'cwd').mockReturnValue(root);

    await expect(formatExistingFile(relative(root, file), edited)).resolves.toBe(
      "import type { StorybookConfig } from '@storybook/vue3-vite';\nexport default { addons: ['a', 'b'] };\n"
    );
  });

  it('leaves the edit alone when the project only has an .editorconfig', async () => {
    const file = createProject({ '.editorconfig': 'root = true\n[*]\nindent_size = 2\n' });

    await expect(formatExistingFile(file, edited)).resolves.toBe(edited);
  });
});

describe('formatFileContent', () => {
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('prefers the Prettier of the project over the one next to Storybook', async () => {
    const file = createProject({ '.prettierrc': '{}' });
    const stub = join(root, 'node_modules', 'project-prettier');
    mkdirSync(stub);
    writeFileSync(join(stub, 'package.json'), '{ "name": "prettier", "main": "index.cjs" }');
    writeFileSync(
      join(stub, 'index.cjs'),
      "module.exports = { resolveConfig: async () => ({ semi: false }), format: async (code) => 'project:' + code };\n"
    );
    rmSync(join(root, 'node_modules', 'prettier'));
    symlinkSync(stub, join(root, 'node_modules', 'prettier'));

    await expect(formatFileContent(file, edited)).resolves.toBe(`project:${edited}`);
  });
});

describe('formatCode', () => {
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const jsx = `<Button label='Go' onClick={() => { setCount(count + 1) }} size="large" />`;

  it('writes an expression as the project Prettier writes it, as wide as asked', async () => {
    const file = createProject({ '.prettierrc': '{ "jsxSingleQuote": true, "semi": false }' });

    await expect(formatCode(file, jsx, 80)).resolves.toBe(
      `<Button\n  label='Go'\n  onClick={() => {\n    setCount(count + 1)\n  }}\n  size='large'\n/>`
    );
    await expect(formatCode(file, '(args) => <Button {...args} />', 40)).resolves.toBe(
      '(args) => <Button {...args} />'
    );
    await expect(formatCode(file, 'function Primary() { return <Button /> }', 80)).resolves.toBe(
      'function Primary() {\n  return <Button />\n}'
    );
  });

  it('writes lines that end in a newline alone, without a pragma, whatever the project writes', async () => {
    const file = createProject({
      '.editorconfig': '[*]\nend_of_line = crlf\n',
      '.prettierrc': '{ "insertPragma": true }',
    });

    await expect(formatCode(file, '<Button label="Go" size="large" />', 20)).resolves.toBe(
      '<Button\n  label="Go"\n  size="large"\n/>'
    );
  });

  it('writes the templates of Angular and Vue, and html, by their own parsers', async () => {
    const file = createProject({ '.prettierrc': '{}' });
    const angular =
      '<div><sb-button label="Save" [primary]="true" size="large"></sb-button>@if (on) {<b>{{ label }}</b>}</div>';
    await expect(formatCode(file, angular, 40, 'angular')).resolves.toBe(
      '<div>\n  <sb-button\n    label="Save"\n    [primary]="true"\n    size="large"\n  ></sb-button>\n  @if (on) {\n    <b>{{ label }}</b>\n  }\n</div>'
    );
    // A Vue template is written as what stands inside a `<template>`, as wide as asked.
    const vue = '<MyButton :count="count" size="large" @click="onClick" />';
    await expect(formatCode(file, vue, 80, 'vue')).resolves.toBe(vue);
    await expect(formatCode(file, vue, 40, 'vue')).resolves.toBe(
      '<MyButton\n  :count="count"\n  size="large"\n  @click="onClick"\n/>'
    );
    await expect(
      formatCode(file, '<my-button label="Save"   primary></my-button>', 80, 'html')
    ).resolves.toBe('<my-button label="Save" primary></my-button>');
  });

  it("writes a template with the project's options for files of its language", async () => {
    const file = createProject({
      '.prettierrc': '{ "overrides": [{ "files": "*.vue", "options": { "tabWidth": 4 } }] }',
    });
    await expect(
      formatCode(file, '<A :b="b" :c="c" :d="d" :e="e" :f="f" />', 30, 'vue')
    ).resolves.toBe('<A\n    :b="b"\n    :c="c"\n    :d="d"\n    :e="e"\n    :f="f"\n/>');
  });

  it('writes no Vue template whose lines Prettier keeps as they are', async () => {
    const file = createProject({ '.prettierrc': '{}' });
    await expect(formatCode(file, '<pre>  a\n    b</pre>', 40, 'vue')).resolves.toBeUndefined();
    await expect(
      formatCode(file, '<A :title="`one\n    two`" label="x" />', 40, 'vue')
    ).resolves.toBeUndefined();
    await expect(
      formatCode(file, '<A label="one\n    two" />', 40, 'vue')
    ).resolves.toBeUndefined();
    await expect(
      formatCode(file, '<p>{{ `one\n    two` }}</p>', 40, 'vue')
    ).resolves.toBeUndefined();
    // A template string on one line, and an expression over several, are written as any other code.
    await expect(formatCode(file, '<A :title="`Hi`"\n   label="x" />', 80, 'vue')).resolves.toBe(
      '<A :title="`Hi`" label="x" />'
    );
    await expect(formatCode(file, '<A :style="{\n  color: c,\n}" />', 80, 'vue')).resolves.toBe(
      '<A\n  :style="{\n    color: c,\n  }"\n/>'
    );
  });

  // A plugin that writes what it reads after `<prefix>:`.
  const stubPlugin = (file: string, prefix: string) =>
    writeFileSync(
      file,
      `module.exports = {
        parsers: { svelte: { parse: (text) => ({ text }), astFormat: '${prefix}', locStart: () => 0, locEnd: () => 0 } },
        printers: { ${prefix}: { print: (path) => '${prefix}:' + path.node.text } },
      };`
    );

  it("writes Svelte markup only with the project's plugin of Svelte", async () => {
    const file = createProject({ '.prettierrc': '{}' });
    await expect(formatCode(file, '<Button label="Go" />', 80, 'svelte')).resolves.toBeUndefined();

    mkdirSync(join(root, 'node_modules', 'prettier-plugin-svelte'));
    stubPlugin(join(root, 'node_modules', 'prettier-plugin-svelte', 'index.js'), 'svelte');
    await expect(formatCode(file, '<Button label="Go" />', 80, 'svelte')).resolves.toBe(
      'svelte:<Button label="Go" />'
    );
  });

  it('keeps the plugin of Svelte in the place the config names it, as Prettier takes the last', async () => {
    const file = createProject({
      '.prettierrc': '{ "plugins": ["prettier-plugin-svelte", "./after.cjs"] }',
    });
    mkdirSync(join(root, 'node_modules', 'prettier-plugin-svelte'));
    stubPlugin(join(root, 'node_modules', 'prettier-plugin-svelte', 'index.js'), 'svelte');
    stubPlugin(join(root, 'after.cjs'), 'after');

    await expect(formatCode(file, '<Button label="Go" />', 80, 'svelte')).resolves.toBe(
      'after:<Button label="Go" />'
    );
  });

  it('keeps the plugin of Svelte in its place where the config gives it by its path', async () => {
    const file = createProject({});
    const installed = join(root, 'node_modules', 'prettier-plugin-svelte', 'index.js');
    mkdirSync(join(root, 'node_modules', 'prettier-plugin-svelte'));
    stubPlugin(installed, 'svelte');
    stubPlugin(join(root, 'after.cjs'), 'after');
    writeFileSync(
      join(root, '.prettierrc'),
      JSON.stringify({ plugins: [installed, './after.cjs'] })
    );

    await expect(formatCode(file, '<Button label="Go" />', 80, 'svelte')).resolves.toBe(
      'after:<Button label="Go" />'
    );
  });

  it('writes nothing without a Prettier or for code Prettier cannot read', async () => {
    const file = createProject({});

    await expect(formatCode(file, '<Button', 80)).resolves.toBeUndefined();
    rmSync(join(root, 'node_modules', 'prettier'));
    await expect(formatCode(file, jsx, 80)).resolves.toBeUndefined();
  });
});
