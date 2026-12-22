import * as fs from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { ProjectFileTracker } from 'storybook/internal/component-meta';

import { dedent } from 'ts-dedent';

import type { StoryRef } from '../getComponentImports.ts';
import { ComponentMetaManager } from './ComponentMetaManager.ts';
import { cleanup, createTempDir, tsconfigJSON, writeFiles } from './test-helpers.ts';
import { type ComparedFiles, NativeProject } from '@storybook/component-meta-typescript';
import { loadTestTypeScript } from '@storybook/component-meta-typescript/testing';

const typescript = await loadTestTypeScript();

describe('freshness without onFilesChanged', () => {
  let tempDir: string | undefined;
  let manager: ComponentMetaManager;

  afterEach(() => {
    vi.restoreAllMocks();
    manager?.dispose();
    if (tempDir) {
      cleanup(tempDir);
      tempDir = undefined;
    }
  });

  it(
    're-extracts an edit to a file the component reaches through imports',
    { timeout: 30_000 },
    () => {
      tempDir = createTempDir();
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'tokens.ts': 'export interface Tokens { label: string }',
        'props.ts': `export type { Tokens as ButtonProps } from './tokens';`,
        'Button.tsx': dedent`
          import React from 'react';
          import type { ButtonProps } from './props';
          export const Button = (_props: ButtonProps) => <button />;
        `,
        'Button.stories.tsx': dedent`
          import { Button } from './Button';
          export default { component: Button };
        `,
      });
      manager = new ComponentMetaManager(typescript);
      const extractButtonProps = () => {
        const entry: StoryRef = {
          storyPath: files['Button.stories.tsx'],
          component: {
            componentName: 'Button',
            importName: 'Button',
            path: files['Button.tsx'],
            isPackage: false,
          },
        };
        manager.batchExtract([entry]);
        return Object.keys(entry.component?.reactComponentMeta?.props ?? {});
      };
      expect(extractButtonProps()).toEqual(['label']);

      fs.writeFileSync(
        files['tokens.ts'],
        'export interface Tokens { label: string; disabled?: boolean }'
      );
      const later = new Date(Date.now() + 10_000);
      fs.utimesSync(files['tokens.ts'], later, later);

      expect(extractButtonProps()).toEqual(['label', 'disabled']);
    }
  );

  it(
    'retries a package without types and a .js file only once, whichever file imports them',
    { timeout: 30_000 },
    async () => {
      tempDir = createTempDir();
      const component = (name: string) => dedent`
        import React from 'react';
        import untyped from 'untyped-pkg';
        import { legacy } from './legacy';
        export const ${name} = (_props: { label: string }) => <button>{[untyped, legacy]}</button>;
      `;
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'node_modules/untyped-pkg/package.json': '{ "name": "untyped-pkg", "main": "index.js" }',
        'node_modules/untyped-pkg/index.js': 'module.exports = 1;',
        'legacy.js': 'export const legacy = 1;',
        'Button.tsx': component('Button'),
        'Card.tsx': component('Card'),
        'Button.stories.tsx': dedent`
          import { Button } from './Button';
          export default { component: Button };
        `,
      });
      manager = new ComponentMetaManager(await loadTestTypeScript('compiler'));
      const invalidate = vi.spyOn(ProjectFileTracker.prototype, 'invalidateResolutions');
      const entry = (name: string): StoryRef => ({
        storyPath: files['Button.stories.tsx'],
        component: {
          componentName: name,
          importName: name,
          path: files[`${name}.tsx`],
          isPackage: false,
        },
      });

      manager.batchExtract([entry('Button')]);
      manager.batchExtract([entry('Button')]);
      manager.batchExtract([entry('Card')]);

      expect(invalidate).toHaveBeenCalledOnce();
    }
  );

  // What compares the files of a project with the disk, for each TypeScript API. The native
  // project keeps its comparison to itself.
  type Comparer = { ensureFresh(fileNames: string[]): boolean };
  it.each([
    ['compiler', ProjectFileTracker.prototype as Comparer],
    ['native', NativeProject.prototype as unknown as Comparer],
  ] as const)(
    'compares the files that the stories of one call share with the disk once, with the %s API',
    { timeout: 30_000 },
    async (api, comparer) => {
      const names = ['Button', 'Card', 'Icon'];
      tempDir = createTempDir();
      // Every story imports its component through one barrel, as the stories of a library do.
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'index.ts': names.map((name) => `export * from './${name}';`).join('\n'),
        ...Object.fromEntries(
          names.flatMap((name) => [
            [`${name}.props.ts`, `export interface ${name}Props { label: string }`],
            [
              `${name}.tsx`,
              dedent`
                import React from 'react';
                import type { ${name}Props } from './${name}.props';
                export const ${name} = (_props: ${name}Props) => <div />;
              `,
            ],
            [
              `${name}.stories.tsx`,
              `import { ${name} } from './index';\nexport default { component: ${name} };`,
            ],
          ])
        ),
      });
      manager = new ComponentMetaManager(await loadTestTypeScript(api));
      const ensureFresh = vi.spyOn(comparer, 'ensureFresh');
      // One story after another, with what the call compared, as the docgen worker extracts the
      // components that are asked for together. Gives the files compared after each story.
      const extractInOneCall = () => {
        const entries = names.map((name): StoryRef => ({
          storyPath: files[`${name}.stories.tsx`],
          component: {
            componentName: name,
            importName: name,
            path: files[`${name}.tsx`],
            isPackage: false,
          },
        }));
        ensureFresh.mockClear();
        const compared: ComparedFiles = new Map();
        return entries.map((entry) => {
          manager.batchExtract([entry], undefined, compared);
          return {
            props: Object.keys(entry.component?.reactComponentMeta?.props ?? {}),
            compared: ensureFresh.mock.calls.flat(2).length,
          };
        });
      };
      extractInOneCall();

      fs.writeFileSync(
        files['Card.props.ts'],
        'export interface CardProps { label: string; elevated?: boolean }'
      );
      const later = new Date(Date.now() + 10_000);
      fs.utimesSync(files['Card.props.ts'], later, later);
      const [button, card, icon] = extractInOneCall();

      // The next call reads the edit.
      expect(card.props).toEqual(['label', 'elevated']);
      // The first story compares the barrel and all it forwards. A later one compares its own
      // story and component, and nothing of that again.
      expect(button.compared).toBeGreaterThanOrEqual(8);
      expect(card.compared - button.compared).toBeLessThanOrEqual(3);
      expect(icon.compared - card.compared).toBeLessThanOrEqual(3);
    }
  );

  it('reads a tsconfig as edited since the last request', { timeout: 30_000 }, () => {
    tempDir = createTempDir();
    const tsconfig = (tokens: string) =>
      tsconfigJSON({ compilerOptions: { jsx: 'react-jsx', paths: { tokens: [tokens] } } });
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfig('./small.ts'),
      'small.ts': 'export interface Tokens { label: string }',
      'large.ts': 'export interface Tokens { label: string; disabled?: boolean }',
      'Button.tsx': dedent`
        import React from 'react';
        import type { Tokens } from 'tokens';
        export const Button = (_props: Tokens) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import { Button } from './Button';
        export default { component: Button };
      `,
    });
    manager = new ComponentMetaManager(typescript);
    const extractButtonProps = () => {
      const entry: StoryRef = {
        storyPath: files['Button.stories.tsx'],
        component: {
          componentName: 'Button',
          importName: 'Button',
          path: files['Button.tsx'],
          isPackage: false,
        },
      };
      manager.batchExtract([entry]);
      return Object.keys(entry.component?.reactComponentMeta?.props ?? {});
    };
    expect(extractButtonProps()).toEqual(['label']);

    fs.writeFileSync(files['tsconfig.json'], tsconfig('./large.ts'));
    const later = new Date(Date.now() + 10_000);
    fs.utimesSync(files['tsconfig.json'], later, later);

    expect(extractButtonProps()).toEqual(['label', 'disabled']);
  });

  it(
    're-extracts an edit to a type file that the project of another tsconfig read first',
    { timeout: 30_000 },
    () => {
      tempDir = createTempDir();
      const component = (name: string) => dedent`
        import React from 'react';
        import type { Tokens } from '../shared/tokens';
        export const ${name} = (_props: Tokens) => <button />;
      `;
      const story = (name: string) => dedent`
        import { ${name} } from './${name}';
        export default { component: ${name} };
      `;
      const files = writeFiles(tempDir, {
        'shared/tokens.ts': 'export interface Tokens { label: string }',
        'a/tsconfig.json': tsconfigJSON(),
        'a/Button.tsx': component('Button'),
        'a/Button.stories.tsx': story('Button'),
        'b/tsconfig.json': tsconfigJSON(),
        'b/Card.tsx': component('Card'),
        'b/Card.stories.tsx': story('Card'),
      });
      manager = new ComponentMetaManager(typescript);
      const extractProps = (dir: string, name: string) => {
        const entry: StoryRef = {
          storyPath: files[`${dir}/${name}.stories.tsx`],
          component: {
            componentName: name,
            importName: name,
            path: files[`${dir}/${name}.tsx`],
            isPackage: false,
          },
        };
        manager.batchExtract([entry]);
        return Object.keys(entry.component?.reactComponentMeta?.props ?? {});
      };
      expect(extractProps('a', 'Button')).toEqual(['label']);
      expect(extractProps('b', 'Card')).toEqual(['label']);

      fs.writeFileSync(
        files['shared/tokens.ts'],
        'export interface Tokens { label: string; disabled?: boolean }'
      );
      const later = new Date(Date.now() + 10_000);
      fs.utimesSync(files['shared/tokens.ts'], later, later);

      expect(extractProps('a', 'Button')).toEqual(['label', 'disabled']);
      expect(extractProps('b', 'Card')).toEqual(['label', 'disabled']);
    }
  );
});
