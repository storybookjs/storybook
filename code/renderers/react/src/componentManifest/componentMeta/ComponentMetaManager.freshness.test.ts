import * as fs from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { ProjectFileTracker } from 'storybook/internal/component-meta';

import { dedent } from 'ts-dedent';

import type { StoryRef } from '../getComponentImports.ts';
import { ComponentMetaManager } from './ComponentMetaManager.ts';
import { cleanup, createTempDir, tsconfigJSON, writeFiles } from './test-helpers.ts';
import { loadTestTypeScript } from '@storybook/component-meta-typescript/testing';

const typescript = await loadTestTypeScript();

describe('freshness without onFilesChanged', () => {
  let tempDir: string | undefined;
  let manager: ComponentMetaManager;

  afterEach(() => {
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
