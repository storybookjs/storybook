import { forEachInput, forOneInput } from 'storybook/internal/common';
import { rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

import { afterEach, expect, it, vi } from 'vitest';

import type { IndexEntry } from 'storybook/internal/types';

import * as posix from 'pathe';
import { dedent } from 'ts-dedent';

import {
  cleanup,
  createTempDir,
  tsconfigJSON,
  writeFiles,
} from '../componentManifest/componentMeta/test-helpers.ts';
import { createDocgenProvider } from './docgen-worker.ts';

// TypeScript 4.x is a CommonJS module whose exports ESM cannot detect, so a dynamic import only
// exposes the API through `default`.
vi.mock('typescript', async (importOriginal) => ({
  default: await importOriginal<typeof import('typescript')>(),
}));

let tempDir: string | undefined;

afterEach(() => {
  if (tempDir) {
    cleanup(tempDir);
    tempDir = undefined;
  }
});

it(
  'extracts docgen when TypeScript is only reachable through its default export',
  { timeout: 30_000 },
  async () => {
    tempDir = createTempDir('docgen-worker');
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = ({ label }: { label: string }) => <button>{label}</button>;
      `,
      'Button.stories.tsx': dedent`
        import { Button } from './Button';
        export default { component: Button, title: 'Forms/Button' };
        export const Primary = { args: { label: 'Hello' } };
      `,
    });
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(tempDir);

    const docgen = await forOneInput(createDocgenProvider()(forEachInput(async () => undefined)))({
      entry: {
        type: 'story',
        subtype: 'story',
        id: 'forms-button--primary',
        name: 'Primary',
        title: 'Forms/Button',
        importPath: `./${path.relative(tempDir, files['Button.stories.tsx'])}`,
      } as IndexEntry,
    });

    cwd.mockRestore();
    expect(Object.keys(docgen?.argTypes ?? {})).toEqual(['label']);
  }
);

const size = "export type Size = 'small' | 'large';";
const sizeEnum = { name: 'enum', value: ['small', 'large'] };
const sizeUnresolved = { name: 'other', value: 'Size' };

// Starts docgen in a project whose Button takes `size: Size`, where `Size` comes from `import`.
const docgenOfButton = (files: Record<string, string>, sizeImport: string) => {
  tempDir = createTempDir('docgen-worker-fresh');
  const written = writeFiles(tempDir, {
    'tsconfig.json': tsconfigJSON(),
    'Button.tsx': dedent`
      import React from 'react';
      import type { Size } from '${sizeImport}';
      export const Button = ({ size }: { size: Size }) => <button>{size}</button>;
    `,
    'Button.stories.tsx': dedent`
      import { Button } from './Button';
      export default { component: Button, title: 'Forms/Button' };
      export const Primary = {};
    `,
    ...files,
  });
  const dir = tempDir;
  const docgen = forOneInput(createDocgenProvider()(forEachInput(async () => undefined)));
  const entry = {
    type: 'story',
    subtype: 'story',
    id: 'forms-button--primary',
    name: 'Primary',
    title: 'Forms/Button',
    importPath: `./${path.relative(dir, written['Button.stories.tsx'])}`,
  } as IndexEntry;
  const provider = createDocgenProvider()(async (inputs) =>
    inputs.map(() => ({ status: 'fulfilled', value: undefined, dependencies: { files: [] } }))
  );
  return {
    file: (name: string) => path.join(dir, name),
    dependencies: async () => {
      const cwd = vi.spyOn(process, 'cwd').mockReturnValue(dir);
      try {
        const [result] = await provider([{ entry }]);
        return result.dependencies?.files.map((name) => posix.relative(dir, name)).sort();
      } finally {
        cwd.mockRestore();
      }
    },
    sizeType: async () => {
      const cwd = vi.spyOn(process, 'cwd').mockReturnValue(dir);
      try {
        return (await docgen({ entry }))?.argTypes?.size?.type;
      } finally {
        cwd.mockRestore();
      }
    },
  };
};

it(
  'reads a type from a file created, edited, deleted and created again, reached through another file',
  { timeout: 30_000 },
  async () => {
    const { file, sizeType } = docgenOfButton(
      { 'types.ts': "export type { Size } from './size';" },
      './types'
    );
    expect(await sizeType()).toMatchObject(sizeUnresolved);

    writeFileSync(file('size.ts'), size);
    expect(await sizeType()).toMatchObject(sizeEnum);

    writeFileSync(file('size.ts'), "export type Size = 'small' | 'medium' | 'large';");
    expect(await sizeType()).toMatchObject({ name: 'enum', value: ['small', 'medium', 'large'] });

    rmSync(file('size.ts'));
    expect(await sizeType()).toMatchObject(sizeUnresolved);

    writeFileSync(file('size.ts'), size);
    expect(await sizeType()).toMatchObject(sizeEnum);
  }
);

it(
  'reads a type through a file that an edit makes reachable, from a file created with that edit',
  { timeout: 30_000 },
  async () => {
    const { file, sizeType } = docgenOfButton(
      {
        'types.ts': 'export type Size = number;',
        'future.ts': "export type { Size } from './size';",
      },
      './types'
    );
    expect(await sizeType()).toMatchObject({ name: 'number' });

    writeFileSync(file('types.ts'), "export type { Size } from './future';");
    writeFileSync(file('size.ts'), size);

    expect(await sizeType()).toMatchObject(sizeEnum);
  }
);

const buttonFiles = ['Button.stories.tsx', 'Button.tsx', 'tsconfig.json', 'types.ts'];

it(
  'reports the files a payload was read from, and their folders up to the tsconfig',
  { timeout: 30_000 },
  async () => {
    const { dependencies } = docgenOfButton(
      {
        'types.ts': "export type Size = import('./sizes/ui/size').Size;",
        'sizes/ui/size.ts': size,
        'globals.d.ts': dedent`
          /// <reference path="./vendor.d.ts" />
          import type { Theme } from './theme';
          declare global { type AppTheme = Theme; }
        `,
        'vendor.d.ts': 'declare const VERSION: string;',
        'theme.ts': "export type Theme = 'light' | 'dark';",
        'index.ts': "export { Button } from './Button';",
        'Button.stories.tsx': dedent`
          import { Button } from '.';
          export default { component: Button, title: 'Forms/Button' };
          export const Primary = {};
        `,
        'unrelated/utils.ts': 'export const unrelated = 1;',
      },
      './types'
    );

    expect(await dependencies()).toEqual(
      [
        ...buttonFiles,
        'globals.d.ts',
        'index.ts',
        'sizes/ui/size.ts',
        'theme.ts',
        'vendor.d.ts',
        '',
        'sizes',
        'sizes/ui',
        'unrelated',
      ].sort()
    );
  }
);

it.each([
  ['a relative path to a file that is not there yet', '../ui/size', ['../ui', '..']],
  ['a folder without an index file yet', './sizes', ['sizes']],
  ['an alias of a file that is not there yet', '@app/size.types', ['@app/size.types', '@app']],
  ['a component that only a wildcard declares', '@app/Icon.vue', ['@app/Icon.vue', '@app']],
  ['a style sheet behind an alias', '@app/reset.css', []],
  ['a file of an installed package', 'acme-ui/reset', []],
  ['a module of Node.js', 'node:fs', []],
])(
  'reports where an import looked when it is %s',
  { timeout: 30_000 },
  async (_, specifier, expected) => {
    const { dependencies } = docgenOfButton(
      {
        'types.ts': `import '${specifier}';\nexport type Size = number;`,
        'shims.d.ts': "declare module '*.vue';",
        'sizes/README.md': '',
        'node_modules/acme-ui/package.json': '{"name":"acme-ui"}',
      },
      './types'
    );

    expect(await dependencies()).toEqual([...buttonFiles, 'shims.d.ts', '', ...expected].sort());
  }
);

it.each([
  ['an import type', "/** @param {{ size: import('./size').Size }} props */"],
  ['an import tag', "/** @import { Size } from './size' */\n/** @param {{ size: Size }} props */"],
])('reports a file that JavaScript reads through %s', { timeout: 30_000 }, async (_, jsDoc) => {
  const { dependencies } = docgenOfButton(
    {
      'tsconfig.json': JSON.stringify({
        compilerOptions: { allowJs: true, checkJs: true, jsx: 'react-jsx', strict: true },
      }),
      'types.ts': 'export type Size = number;',
      'size.ts': size,
      'Label.jsx': `import React from 'react';\n${jsDoc}\nexport const Label = (props) => <i>{props.size}</i>;`,
      'Button.stories.tsx': dedent`
        import { Label } from './Label.jsx';
        export default { component: Label, title: 'Forms/Button' };
        export const Primary = {};
      `,
    },
    './types'
  );

  expect(await dependencies()).toContain('size.ts');
});
