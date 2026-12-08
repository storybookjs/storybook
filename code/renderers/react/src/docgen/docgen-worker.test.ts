import { rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

import { afterEach, expect, it, vi } from 'vitest';

import type { IndexEntry } from 'storybook/internal/types';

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

    const docgen = await createDocgenProvider()(async () => undefined)({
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
  const docgen = createDocgenProvider()(async () => undefined);
  const entry = {
    type: 'story',
    subtype: 'story',
    id: 'forms-button--primary',
    name: 'Primary',
    title: 'Forms/Button',
    importPath: `./${path.relative(dir, written['Button.stories.tsx'])}`,
  } as IndexEntry;
  return {
    file: (name: string) => path.join(dir, name),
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
  'reads a type from a file created after the first request, reached through another file',
  { timeout: 30_000 },
  async () => {
    const { file, sizeType } = docgenOfButton(
      { 'types.ts': "export type { Size } from './size';" },
      './types'
    );
    expect(await sizeType()).toMatchObject(sizeUnresolved);

    writeFileSync(file('size.ts'), size);

    expect(await sizeType()).toMatchObject(sizeEnum);
  }
);

it(
  'reads a type from a file that is created, deleted and created again',
  { timeout: 30_000 },
  async () => {
    const { file, sizeType } = docgenOfButton({}, './size');
    expect(await sizeType()).toMatchObject(sizeUnresolved);

    writeFileSync(file('size.ts'), size);
    expect(await sizeType()).toMatchObject(sizeEnum);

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

it('drops a type whose file was deleted after the first request', { timeout: 30_000 }, async () => {
  const { file, sizeType } = docgenOfButton({ 'size.ts': size }, './size');
  expect(await sizeType()).toMatchObject(sizeEnum);

  rmSync(file('size.ts'));

  expect(await sizeType()).toMatchObject(sizeUnresolved);
});

it(
  'reads an edit of a file the component reaches only through another file',
  { timeout: 30_000 },
  async () => {
    const { file, sizeType } = docgenOfButton(
      { 'types.ts': "export type { Size } from './size';", 'size.ts': size },
      './types'
    );
    expect(await sizeType()).toMatchObject(sizeEnum);

    writeFileSync(file('size.ts'), "export type Size = 'small' | 'medium' | 'large';");

    expect(await sizeType()).toMatchObject({ name: 'enum', value: ['small', 'medium', 'large'] });
  }
);
