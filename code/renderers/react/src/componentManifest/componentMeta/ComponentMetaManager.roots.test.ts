import { afterEach, describe, expect, it } from 'vitest';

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
const propsFrom = (specifier: string) => dedent`
  import React from 'react';
  import type { Props } from '${specifier}';
  export const Button = (_props: Props) => <button />;
`;
const props = `export interface Props { label: string }`;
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

  // `tsconfig` and `previewFile` name files of `files`.
  const setup = (
    files: Record<string, string | undefined>,
    {
      programRoots,
      tsconfig,
      previewFile,
    }: { programRoots?: 'full'; tsconfig?: string; previewFile?: string } = {}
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
      tsconfig: tsconfig && paths[tsconfig],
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
    'does not keep a component in the program once the only story that imported it stops importing it, and still documents it',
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
    'builds the program once for a batch of stories that no tsconfig includes',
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
      const programs = new Set<unknown>();
      const getProgram = service.getProgram.bind(service);
      service.getProgram = () => {
        const program = getProgram();
        programs.add(program);
        return program;
      };

      manager!.batchExtract(entries);

      expect(entries.map((entry) => !!entry.component?.reactComponentMeta)).toEqual([true, true]);
      expect(programs.size).toBe(1);
    }
  );

  it('extracts a component that no story imports', { timeout: 30_000 }, () => {
    setup({ 'src/Button.stories.tsx': undefined });

    expect(extract()).toEqual(['label']);
  });

  it('picks up a created file that a component already imports', { timeout: 30_000 }, () => {
    setup({ 'src/Button.tsx': propsFrom('./types') });
    expect(extract()).toEqual([]);

    const { 'src/types.ts': types } = writeFiles(tempDir!, { 'src/types.ts': props });
    manager!.onFilesChanged([{ filePath: types, type: 'created' }]);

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
    'sees an augmentation in a file created after the preview failed to import it',
    { timeout: 30_000 },
    () => {
      setup(
        { '.storybook/preview.ts': `import '../src/theme'; export default {};` },
        { previewFile: '.storybook/preview.ts' }
      );
      expect(extract()).toEqual(['label']);

      const { 'src/theme.ts': theme } = writeFiles(tempDir!, {
        'src/theme.ts': augmentation('./Button'),
      });
      manager!.onFilesChanged([{ filePath: theme, type: 'created' }]);

      expect(extract()).toEqual(['label', 'tone']);
    }
  );

  it(
    'sees an augmentation that the preview reaches, edited while the preview did not import it',
    { timeout: 30_000 },
    () => {
      const withTheme = `import '../src/theme'; export default {};`;
      setup(
        { 'src/theme.ts': augmentation('./Button'), '.storybook/preview.ts': withTheme },
        { previewFile: '.storybook/preview.ts' }
      );
      expect(extract()).toEqual(['label', 'tone']);
      const edit = (name: string, text: string) => {
        const { [name]: filePath } = writeFiles(tempDir!, { [name]: text });
        manager!.onFilesChanged([{ filePath, type: 'changed' }]);
      };

      edit('.storybook/preview.ts', 'export default {};');
      expect(extract()).toEqual(['label']);
      edit('src/theme.ts', augmentation('./Button').replace('tone?', 'size?: string; tone?'));
      edit('.storybook/preview.ts', withTheme);

      expect(extract()).toEqual(['label', 'size', 'tone']);
    }
  );

  it(
    'keeps the program as it was when a file that nothing imports is created',
    { timeout: 30_000 },
    () => {
      // A component outside the docgen tsconfig joins its program when docgen asks for it.
      const project = setup(
        {
          'src/Button.stories.tsx': undefined,
          'tsconfig.docgen.json': tsconfigJSON({ include: ['types'] }),
          'types/env.d.ts': `export {};`,
        },
        { tsconfig: 'tsconfig.docgen.json' }
      );
      expect(extract()).toEqual(['label']);
      const { 'src/unused.ts': unused } = writeFiles(tempDir!, {
        'src/unused.ts': `export const unused = 1;`,
      });
      manager!.onFilesChanged([{ filePath: unused, type: 'created' }]);

      expect(project.hasSourceFile(unused)).toBe(false);
      expect(project.hasSourceFile(paths['src/Button.tsx'])).toBe(true);
    }
  );
});
