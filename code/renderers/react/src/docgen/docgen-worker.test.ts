import {
  forEachInput,
  forOneInput,
  runWithDocgenBatchTrace,
  slash,
} from 'storybook/internal/common';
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

it(
  'records tsconfig extends chain, project files, per-project import graph (including import() types and local .d.ts), and uncacheable missing-import status during a traced batch',
  { timeout: 30_000 },
  async () => {
    tempDir = createTempDir('docgen-worker-trace');
    const written = writeFiles(tempDir, {
      'tsconfig.base.json': tsconfigJSON(),
      'tsconfig.json': JSON.stringify({ extends: './tsconfig.base.json' }),
      'global.d.ts': 'declare global { type BrandColor = "blue" | "red"; } export {};',
      'inline-types.ts': "export type Variant = 'solid' | 'outline';",
      'types.ts': "export type { Size } from './size';",
      'Button.tsx': dedent`
        import React from 'react';
        import type { Size } from './types';
        export const Button = ({
          size,
          variant,
        }: {
          size: Size;
          // Spaced import (...) syntax is valid TypeScript and must still enter the import closure.
          variant?: import ('./inline-types').Variant;
        }) => <button>{size}{variant}</button>;
      `,
      'Button.stories.tsx': dedent`
        // @ts-expect-error Vite asset query import has no TypeScript module declaration
        import template from './email.handlebars?raw';
        import { Button } from './Button';
        export default { component: Button, title: 'Forms/Button', args: { template } };
        export const Primary = {};
      `,
      'Card.tsx': dedent`
        import React from 'react';
        import type { Size } from './types';
        export const Card = ({ title, size }: { title: string; size?: Size }) => (
          <div>{title}{size}</div>
        );
      `,
      'Card.stories.tsx': dedent`
        import { Card } from './Card';
        export default { component: Card, title: 'Forms/Card' };
        export const Primary = {};
      `,
    });
    const dir = tempDir;
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(dir);
    try {
      const provider = createDocgenProvider()(forEachInput(async () => undefined));
      const buttonInput = {
        entry: {
          type: 'story',
          subtype: 'story',
          id: 'forms-button--primary',
          name: 'Primary',
          title: 'Forms/Button',
          importPath: `./${path.relative(dir, written['Button.stories.tsx'])}`,
        } as IndexEntry,
      };

      // Before `size.ts` exists, `types.ts` has a missing local import so the input is uncacheable.
      const before = await runWithDocgenBatchTrace(() => provider([buttonInput]));
      const tsconfigPath = slash(written['tsconfig.json']);
      const baseTsconfigPath = slash(written['tsconfig.base.json']);
      const globalDtsPath = slash(written['global.d.ts']);
      const inlineTypesPath = slash(written['inline-types.ts']);
      const beforeInputTrace = before.trace.inputs.get(buttonInput);
      expect(beforeInputTrace?.uncacheable).toBe(true);
      expect([...(beforeInputTrace?.tsconfigs ?? [])]).toEqual([tsconfigPath]);
      const beforeProject = [...before.trace.projects.values()][0];
      const [[, beforeRoots]] = [...(beforeInputTrace?.rootsByProject ?? [])];
      // Project-wide tsconfig chain and ambient `.d.ts` files are recorded once on `sharedRoots`,
      // never duplicated onto every component's per-input roots.
      expect(beforeProject?.sharedRoots?.has(baseTsconfigPath)).toBe(true);
      expect(beforeProject?.sharedRoots?.has(globalDtsPath)).toBe(true);
      expect(beforeRoots.has(globalDtsPath)).toBe(false);
      expect(beforeProject?.getOwnedFileNames?.()).toContain(slash(written['Card.stories.tsx']));

      // Once `size.ts` is created, all imports (including `import('./inline-types').Variant`)
      // resolve cleanly and are recorded in the project's dependency snapshot.
      writeFileSync(path.join(dir, 'size.ts'), size);
      const after = await runWithDocgenBatchTrace(() => provider([buttonInput]));
      const sizePath = slash(path.join(dir, 'size.ts'));
      const afterInputTrace = after.trace.inputs.get(buttonInput);
      const afterProject = [...after.trace.projects.values()][0];
      expect(afterInputTrace?.uncacheable).toBe(false);
      expect(afterProject?.files.get(slash(written['Button.tsx']))?.imports).toContain(
        inlineTypesPath
      );
      expect(afterProject?.files.get(slash(written['types.ts']))?.imports).toContain(sizePath);
      expect(afterProject?.files.get(sizePath)).toEqual({
        mtimeMs: expect.any(Number),
        size: expect.any(Number),
        imports: [],
      });
      expect(after.value[0].status).toBe('fulfilled');
      if (after.value[0].status === 'fulfilled') {
        expect(after.value[0].value?.argTypes?.size?.type).toMatchObject(sizeEnum);
      }

      // Multi-component batch sharing a barrel exercises the `compared` skip on Card while keeping
      // both components' subgraphs complete in the project snapshot.
      const cardInput = {
        entry: {
          type: 'story',
          subtype: 'story',
          id: 'forms-card--primary',
          name: 'Primary',
          title: 'Forms/Card',
          importPath: `./${path.relative(dir, written['Card.stories.tsx'])}`,
        } as IndexEntry,
      };
      const sharedBatch = await runWithDocgenBatchTrace(() => provider([buttonInput, cardInput]));
      expect(sharedBatch.trace.inputs.get(buttonInput)?.uncacheable).toBe(false);
      expect(sharedBatch.trace.inputs.get(cardInput)?.uncacheable).toBe(false);
      const sharedProject = [...sharedBatch.trace.projects.values()][0];
      expect(sharedProject?.sharedRoots?.has(globalDtsPath)).toBe(true);
      expect(sharedProject?.files.has(slash(written['Button.stories.tsx']))).toBe(true);
      expect(sharedProject?.files.has(slash(written['Card.stories.tsx']))).toBe(true);
      expect(sharedProject?.files.get(slash(written['Card.tsx']))?.imports).toContain(
        slash(written['types.ts'])
      );
      expect(sharedProject?.files.get(slash(written['types.ts']))?.imports).toContain(sizePath);
    } finally {
      cwd.mockRestore();
    }
  }
);
