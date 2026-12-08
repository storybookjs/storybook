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
    'with docgenTsconfig %s, builds the program from the stories and .d.ts files, and from every file only with full',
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

  it.each([
    [
      'a theme module',
      {
        'src/theme/button.ts': augmentation('../Button'),
        'src/theme/index.ts': `import './button'; export const theme = {};`,
        '.storybook/preview.ts': `import { theme } from '../src/theme'; export default { theme };`,
      },
    ],
    [
      'a type-only import',
      {
        'src/main.ts': augmentation('./Button'),
        '.storybook/preview.ts': `import type {} from '../src/main'; export default {};`,
      },
    ],
  ])(
    'sees an augmentation that the preview file outside the include reaches through %s',
    { timeout: 30_000 },
    (_via, files) => {
      setup(
        { 'tsconfig.json': tsconfigJSON({ include: ['src'] }), ...files },
        undefined,
        '.storybook/preview.ts'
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
    const { compilerOptions } = JSON.parse(tsconfigJSON());
    setup({
      'tsconfig.json': tsconfigJSON({
        compilerOptions: { ...compilerOptions, paths: { '#types': ['./types/props.ts'] } },
      }),
      'src/Button.tsx': propsFrom('#types'),
      'types/props.ts': props,
    });

    expect(extract()).toEqual(['label']);
  });
});
