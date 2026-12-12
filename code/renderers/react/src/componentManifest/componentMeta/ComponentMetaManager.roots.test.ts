import { afterEach, describe, expect, it, vi } from 'vitest';

import { dedent } from 'ts-dedent';

import type { StoryRef } from '../getComponentImports.ts';
import { ComponentMetaManager } from './ComponentMetaManager.ts';
import { cleanup, createTempDir, tsconfigJSON, writeFiles } from './test-helpers.ts';
import { loadTestTypeScript } from '@storybook/component-meta-typescript/testing';

const typescript = await loadTestTypeScript();

const button = dedent`
  import React from 'react';
  export interface ButtonProps { label: string }
  export const Button = (_props: ButtonProps) => <button />;
`;
const augmentation = (target: string) => dedent`
  export {};
  declare module '${target}' {
    interface ButtonProps { tone?: 'calm' | 'loud' }
  }
`;

describe('ComponentMetaManager program roots', () => {
  let tempDir: string | undefined;
  let manager: ComponentMetaManager | undefined;
  let paths: Record<string, string>;

  afterEach(() => {
    manager?.dispose();
    manager = undefined;
    if (tempDir) {
      cleanup(tempDir);
      tempDir = undefined;
    }
  });

  // `previewFile` names a file of `files`.
  const setup = (
    files: Record<string, string | undefined>,
    { programRoots, previewFile }: { programRoots?: 'full'; previewFile?: string } = {}
  ) => {
    tempDir = createTempDir();
    const all = {
      'tsconfig.json': tsconfigJSON(),
      'src/Button.tsx': button,
      'src/Button.stories.tsx': `import { Button } from './Button'; export default { component: Button };`,
      ...files,
    };
    paths = writeFiles(
      tempDir,
      Object.fromEntries(
        Object.entries(all).filter((entry): entry is [string, string] => !!entry[1])
      )
    );
    manager = new ComponentMetaManager(typescript, undefined, {
      programRoots,
      previewFile: previewFile && paths[previewFile],
    });
    return manager.getProjectForFile(paths['src/Button.tsx']);
  };

  const extract = () => {
    const entry: StoryRef = {
      storyPath: paths['src/Button.stories.tsx'] ?? paths['src/Button.tsx'],
      component: {
        componentName: 'Button',
        importId: './Button',
        importName: 'Button',
        path: paths['src/Button.tsx'],
        isPackage: false,
      },
    };
    manager!.batchExtract([entry]);
    return Object.keys(entry.component?.reactComponentMeta?.props ?? {}).sort();
  };

  it.each([
    [undefined, false],
    ['full' as const, true],
  ])(
    'with programRoots %s, builds the program from the stories and .d.ts files, and from every file only with full',
    { timeout: 30_000 },
    (programRoots, hasServer) => {
      const project = setup(
        {
          'src/server.ts': `import { Button } from './Button'; export const handler = Button;`,
          'src/globals.d.ts': `declare const __APP_VERSION__: string;`,
        },
        { programRoots }
      );

      expect(extract()).toEqual(['label']);
      expect(project.hasSourceFile(paths['src/globals.d.ts'])).toBe(true);
      expect(project.hasSourceFile(paths['src/server.ts'])).toBe(hasServer);
    }
  );

  it(
    'still documents a component after the only story that imported it stops importing it',
    { timeout: 30_000 },
    () => {
      const project = setup({});
      expect(extract()).toEqual(['label']);
      const { 'src/Button.stories.tsx': story } = writeFiles(tempDir!, {
        'src/Button.stories.tsx': `export default { title: 'Button' };`,
      });
      manager!.onFilesChanged([{ filePath: story, type: 'changed' }]);

      expect(project.hasSourceFile(paths['src/Button.tsx'])).toBe(false);
      expect(extract()).toEqual(['label']);
    }
  );

  it(
    'builds the program once for a batch of stories in a project without a tsconfig',
    { timeout: 30_000 },
    () => {
      setup({
        'tsconfig.json': undefined,
        'src/Card.tsx': button.replaceAll('Button', 'Card'),
        'src/Card.stories.tsx': `import { Card } from './Card'; export default { component: Card };`,
      });
      const entries = ['Button', 'Card'].map((name): StoryRef => ({
        storyPath: paths[`src/${name}.stories.tsx`],
        component: {
          componentName: name,
          importId: `./${name}`,
          importName: name,
          path: paths[`src/${name}.tsx`],
          isPackage: false,
        },
      }));
      // The language service of the compiler-API project; the native project has none.
      const { service } = manager!.getProjectForFile(entries[0].storyPath) as unknown as {
        service?: { getProgram(): unknown };
      };
      if (!service) {
        return;
      }
      const getProgram = vi.spyOn(service, 'getProgram');

      manager!.batchExtract(entries);

      expect(entries.map((entry) => !!entry.component?.reactComponentMeta)).toEqual([true, true]);
      expect(new Set(getProgram.mock.results.map(({ value }) => value)).size).toBe(1);
    }
  );

  it('extracts a component that no story imports', { timeout: 30_000 }, () => {
    setup({ 'src/Button.stories.tsx': undefined });

    expect(extract()).toEqual(['label']);
  });

  it(
    'sees an augmentation that only a type-only import in the preview file outside the include reaches',
    { timeout: 30_000 },
    () => {
      setup(
        {
          'tsconfig.json': tsconfigJSON({ include: ['src'] }),
          'src/main.ts': augmentation('./Button'),
          '.storybook/preview.ts': `import type {} from '../src/main'; export default {};`,
        },
        { previewFile: '.storybook/preview.ts' }
      );

      expect(extract()).toEqual(['label', 'tone']);
    }
  );

  it(
    'sees an augmentation that the preview file reaches in a project without a tsconfig',
    { timeout: 30_000 },
    () => {
      setup(
        {
          'tsconfig.json': undefined,
          'src/theme.ts': augmentation('./Button'),
          '.storybook/preview.ts': `import '../src/theme'; export default {};`,
        },
        { previewFile: '.storybook/preview.ts' }
      );

      expect(extract()).toEqual(['label', 'tone']);
    }
  );

  // The request-time check also compares the files the preview imports with the disk.
  it(
    'sees an edit to an augmentation that only the preview file reaches',
    { timeout: 30_000 },
    () => {
      setup(
        {
          'src/theme.ts': augmentation('./Button'),
          '.storybook/preview.ts': `import '../src/theme'; export default {};`,
        },
        { previewFile: '.storybook/preview.ts' }
      );
      expect(extract()).toEqual(['label', 'tone']);

      writeFiles(tempDir!, {
        'src/theme.ts': augmentation('./Button').replace('tone?', 'size?: string; tone?'),
      });

      expect(extract()).toEqual(['label', 'size', 'tone']);
    }
  );
});
