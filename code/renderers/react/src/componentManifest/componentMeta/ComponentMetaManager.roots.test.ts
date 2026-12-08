import { afterEach, describe, expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import type { StoryRef } from '../getComponentImports.ts';
import { ComponentMetaManager } from './ComponentMetaManager.ts';
import { cleanup, createTempDir, tsconfigJSON, writeFiles } from './test-helpers.ts';
import { DOCGEN_TS_API, loadTestTypeScript } from '@storybook/component-meta-typescript/testing';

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
const augmentation = dedent`
  export {};
  declare module './Button' {
    interface ButtonProps { tone?: 'calm' | 'loud' }
  }
`;
const { jsx: _jsx, ...optionsWithoutJsx } = JSON.parse(tsconfigJSON()).compilerOptions;
const withOptions = (compilerOptions: Record<string, unknown>, rest: object = {}) =>
  JSON.stringify({
    compilerOptions: { ...optionsWithoutJsx, jsx: 'react-jsx', ...compilerOptions },
    ...rest,
  });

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

  const setup = (
    files: Record<string, string | undefined>,
    docgenTsconfig?: string,
    previewFile?: string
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
      tsconfig: docgenTsconfig,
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
    ['full', true],
  ])(
    'with docgenTsconfig %s, roots on the stories and .d.ts files, and on every file only with full',
    { timeout: 30_000 },
    (docgenTsconfig, hasServer) => {
      const project = setup(
        {
          'src/server.ts': `import { Button } from './Button'; export const handler = Button;`,
          'src/globals.d.ts': `declare const __APP_VERSION__: string;`,
        },
        docgenTsconfig
      );

      expect(extract()).toEqual(['label']);
      expect(project.hasSourceFile(paths['src/globals.d.ts'])).toBe(true);
      expect(project.hasSourceFile(paths['src/server.ts'])).toBe(hasServer);
    }
  );

  // The native project has no file tracker; its `ensureFiles` checks the program itself.
  it.skipIf(DOCGEN_TS_API === 'native')(
    'does not make a component that a story imports a root',
    { timeout: 30_000 },
    () => {
      const project = setup({});
      extract();
      const { files } = project as unknown as { files: { getScriptFileNames(): string[] } };

      expect(files.getScriptFileNames()).not.toContain(paths['src/Button.tsx']);
    }
  );

  it('extracts a component that no story imports', { timeout: 30_000 }, () => {
    setup({ 'src/Button.stories.tsx': undefined });

    expect(extract()).toEqual(['label']);
  });

  it('roots a story that is created after the program was built', { timeout: 30_000 }, () => {
    const project = setup({});
    extract();
    const { 'src/Card.stories.tsx': card } = writeFiles(tempDir!, {
      'src/Card.stories.tsx': `export default { title: 'Card' };`,
    });
    manager!.onFilesChanged([{ filePath: card, type: 'created' }]);

    expect(project.hasSourceFile(card)).toBe(true);
  });

  it('picks up a created file that a component already imports', { timeout: 30_000 }, () => {
    setup({ 'src/Button.tsx': propsFrom('./types') });
    expect(extract()).toEqual([]);

    const { 'src/types.ts': types } = writeFiles(tempDir!, { 'src/types.ts': props });
    manager!.onFilesChanged([{ filePath: types, type: 'created' }]);

    expect(extract()).toEqual(['label']);
  });

  it.each([
    ['src/theme.ts', undefined, ['label']],
    ['src/theme.d.ts', undefined, ['label', 'tone']],
    ['src/theme.ts', 'full', ['label', 'tone']],
  ])(
    'sees a module augmentation in %s that no story imports, with docgenTsconfig %s, as %j',
    { timeout: 30_000 },
    (file, docgenTsconfig, expected) => {
      setup({ [file]: augmentation }, docgenTsconfig);

      expect(extract()).toEqual(expected);
    }
  );

  it(
    'sees an augmentation that the preview file outside the include reaches through a theme module',
    { timeout: 30_000 },
    () => {
      setup(
        {
          'tsconfig.json': tsconfigJSON({ include: ['src'] }),
          'src/theme/button.ts': augmentation.replace("'./Button'", "'../Button'"),
          'src/theme/index.ts': `import './button'; export const theme = {};`,
          '.storybook/preview.tsx': `import { theme } from '../src/theme'; export default { theme };`,
        },
        undefined,
        '.storybook/preview.tsx'
      );

      expect(extract()).toEqual(['label', 'tone']);
    }
  );

  it(
    'sees an augmentation in a file that only a type-only import in the preview file reaches',
    { timeout: 30_000 },
    () => {
      setup(
        {
          'tsconfig.json': tsconfigJSON({ include: ['src'] }),
          'src/main.ts': augmentation,
          '.storybook/preview.ts': `import type {} from '../src/main'; export default {};`,
        },
        undefined,
        '.storybook/preview.ts'
      );

      expect(extract()).toEqual(['label', 'tone']);
    }
  );

  it(
    "sees with 'full' an augmentation that only the preview file outside the include reaches",
    { timeout: 30_000 },
    () => {
      setup(
        {
          'tsconfig.json': tsconfigJSON({ include: ['src'] }),
          '.storybook/theme.ts': augmentation.replace("'./Button'", "'../src/Button'"),
          '.storybook/preview.tsx': `import './theme'; export default {};`,
        },
        'full',
        '.storybook/preview.tsx'
      );

      expect(extract()).toEqual(['label', 'tone']);
    }
  );

  it(
    'sees an edit to a type file made while no import reached it',
    { timeout: 30_000 },
    async () => {
      setup({ 'src/Button.tsx': propsFrom('./types'), 'src/types.ts': props });
      expect(extract()).toEqual(['label']);
      // Distinct mtimes, so that each edit registers.
      const edit = async (file: string, content: string) => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        const { [file]: path } = writeFiles(tempDir!, { [file]: content });
        manager!.onFilesChanged([{ filePath: path, type: 'changed' }]);
      };

      await edit('src/Button.tsx', button.replace('label: string', 'own: string'));
      expect(extract()).toEqual(['own']);
      await edit('src/types.ts', `export interface Props { label: string; size: number }`);
      await edit('src/Button.tsx', propsFrom('./types'));

      expect(extract()).toEqual(['label', 'size']);
    }
  );

  it(
    'documents a component once the only story that imported it stops importing it',
    { timeout: 30_000 },
    () => {
      setup({});
      expect(extract()).toEqual(['label']);
      const { 'src/Button.stories.tsx': story } = writeFiles(tempDir!, {
        'src/Button.stories.tsx': `export default { title: 'Button' };`,
      });
      manager!.onFilesChanged([{ filePath: story, type: 'changed' }]);

      expect(extract()).toEqual(['label']);
      expect(extract()).toEqual(['label']);
    }
  );

  it(
    'sees an augmentation that the preview file reaches in a project without a tsconfig',
    { timeout: 30_000 },
    () => {
      setup(
        {
          'tsconfig.json': undefined,
          'src/theme.ts': augmentation.replace("'./Button'", "'./Button'"),
          '.storybook/preview.ts': `import '../src/theme'; export default {};`,
        },
        undefined,
        '.storybook/preview.ts'
      );

      expect(extract()).toEqual(['label', 'tone']);
    }
  );

  it(
    'does not keep a created file that nothing imports in the program',
    { timeout: 30_000 },
    () => {
      const project = setup({});
      extract();
      const { 'src/unused.ts': unused } = writeFiles(tempDir!, {
        'src/unused.ts': `export const unused = 1;`,
      });
      manager!.onFilesChanged([{ filePath: unused, type: 'created' }]);
      extract();

      expect(project.hasSourceFile(unused)).toBe(false);
    }
  );

  it('keeps the `paths` of the tsconfig', { timeout: 30_000 }, () => {
    setup({
      'tsconfig.json': withOptions({ paths: { '#types': ['./types/props.ts'] } }),
      'src/Button.tsx': propsFrom('#types'),
      'types/props.ts': props,
    });

    expect(extract()).toEqual(['label']);
  });

  it(
    'leaves out an imported .tsx file without `jsx`, as TypeScript does',
    { timeout: 30_000 },
    () => {
      setup({
        'tsconfig.json': JSON.stringify({
          compilerOptions: { ...optionsWithoutJsx, allowImportingTsExtensions: true, noEmit: true },
        }),
        'src/Button.tsx': propsFrom('./props.tsx'),
        'src/props.tsx': props,
      });

      expect(extract()).toEqual([]);
    }
  );
});
