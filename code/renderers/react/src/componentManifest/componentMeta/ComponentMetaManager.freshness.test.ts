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
    'retries the imports of a package without types or a .js file only once',
    { timeout: 30_000 },
    async () => {
      tempDir = createTempDir();
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'node_modules/untyped-pkg/package.json': '{ "name": "untyped-pkg", "main": "index.js" }',
        'node_modules/untyped-pkg/index.js': 'module.exports = 1;',
        'legacy.js': 'export const legacy = 1;',
        'Button.tsx': dedent`
          import React from 'react';
          import untyped from 'untyped-pkg';
          import { legacy } from './legacy';
          export const Button = (_props: { label: string }) => <button>{[untyped, legacy]}</button>;
        `,
        'Button.stories.tsx': dedent`
          import { Button } from './Button';
          export default { component: Button };
        `,
      });
      manager = new ComponentMetaManager(await loadTestTypeScript('compiler'));
      const invalidate = vi.spyOn(ProjectFileTracker.prototype, 'invalidateResolutions');
      const entry = (): StoryRef => ({
        storyPath: files['Button.stories.tsx'],
        component: {
          componentName: 'Button',
          importName: 'Button',
          path: files['Button.tsx'],
          isPackage: false,
        },
      });

      manager.batchExtract([entry()]);
      manager.batchExtract([entry()]);
      manager.batchExtract([entry()]);

      expect(invalidate).toHaveBeenCalledOnce();
    }
  );
});
