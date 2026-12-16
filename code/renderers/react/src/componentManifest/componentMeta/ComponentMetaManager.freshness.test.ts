import * as fs from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { ProjectFileTracker } from 'storybook/internal/component-meta';
import { once } from 'storybook/internal/node-logger';

import { dedent } from 'ts-dedent';

import type { StoryRef } from '../getComponentImports.ts';
import { ComponentMetaManager, projectFilesOf } from './ComponentMetaManager.ts';
import { cleanup, createTempDir, tsconfigJSON, writeFiles } from './test-helpers.ts';
import { NativeProject } from '@storybook/component-meta-typescript';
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
  describe.each([
    ['compiler', ProjectFileTracker.prototype as Comparer],
    ['native', NativeProject.prototype as unknown as Comparer],
  ] as const)('in a batch, with the %s API', (api, comparer) => {
    const setup = async (extraFiles: Record<string, string> = {}) => {
      tempDir = createTempDir();
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        ...Object.fromEntries(
          ['Button', 'Card', 'Icon'].flatMap((name) => [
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
              `import { ${name} } from './${name}';\nexport default { component: ${name} };`,
            ],
          ])
        ),
        ...extraFiles,
      });
      manager = new ComponentMetaManager(await loadTestTypeScript(api));
      const ensureFresh = vi.spyOn(comparer, 'ensureFresh');
      const entry = (name: string, componentFile = `${name}.tsx`): StoryRef => ({
        storyPath: files[`${name}.stories.tsx`],
        component: {
          componentName: name,
          importName: name,
          path: files[componentFile],
          isPackage: false,
        },
      });
      // One story after another with the files of `listed`, as the docgen worker extracts a batch.
      const extractBatch = (entries: StoryRef[], listed = entries, afterFirst = () => {}) => {
        const batchFiles = manager.groupFilesByProject(
          listed.map((listedEntry) => ({
            projectFiles: projectFilesOf(listedEntry),
            files: [listedEntry.storyPath, listedEntry.component!.path!],
          }))
        );
        ensureFresh.mockClear();
        return entries.map((batchEntry, index) => {
          manager.batchExtract([batchEntry], batchFiles);
          if (index === 0) {
            afterFirst();
          }
          return {
            props: Object.keys(batchEntry.component?.reactComponentMeta?.props ?? {}),
            comparisons: ensureFresh.mock.calls.length,
          };
        });
      };
      const edit = (file: string, content: string) => {
        fs.writeFileSync(files[file], content);
        const later = new Date(Date.now() + 10_000);
        fs.utimesSync(files[file], later, later);
      };
      const addCardProp = () =>
        edit('Card.props.ts', 'export interface CardProps { label: string; elevated?: boolean }');
      return { entry, extractBatch, edit, addCardProp, files };
    };

    it(
      'compares the files of the batch with the disk once, for every story of the batch',
      { timeout: 30_000 },
      async () => {
        const { entry, extractBatch, addCardProp } = await setup();
        const entries = () => [entry('Button'), entry('Card'), entry('Icon')];
        extractBatch(entries());

        addCardProp();
        const [button, card, icon] = extractBatch(entries());

        expect(card.props).toEqual(['label', 'elevated']);
        expect(button.comparisons).toBeGreaterThan(0);
        expect([card.comparisons, icon.comparisons]).toEqual([
          button.comparisons,
          button.comparisons,
        ]);
      }
    );

    it(
      'reads an edit to the component of a later story that is in node_modules',
      { timeout: 30_000 },
      async () => {
        const { entry, extractBatch, edit } = await setup({
          'node_modules/cards/package.json': '{ "name": "cards", "types": "index.d.ts" }',
          'node_modules/cards/index.d.ts':
            'export declare const Card: (props: { label: string }) => null;',
          'Card.stories.tsx': `import { Card } from 'cards';\nexport default { component: Card };`,
        });
        const entries = () => [entry('Button'), entry('Card', 'node_modules/cards/index.d.ts')];
        extractBatch(entries());

        edit(
          'node_modules/cards/index.d.ts',
          'export declare const Card: (props: { label: string; elevated?: boolean }) => null;'
        );
        const [, card] = extractBatch(entries());

        expect(card.props).toEqual(['label', 'elevated']);
      }
    );

    it(
      'compares for a later story when the extraction that compares for the batch fails',
      { timeout: 30_000 },
      async () => {
        const { entry, extractBatch, addCardProp, files } = await setup();
        extractBatch([entry('Card')]);
        addCardProp();
        const project = manager.getProjectForFile(files['Card.stories.tsx']);
        const extract = project.extractPropsFromStories.bind(project);
        vi.spyOn(project, 'extractPropsFromStories').mockImplementation((entries, ...rest) => {
          if (entries[0].component?.importName === 'Button') {
            throw new Error('TypeScript dropped the program');
          }
          extract(entries, ...rest);
        });

        const [, card] = extractBatch([entry('Button'), entry('Card')]);

        expect(card.props).toEqual(['label', 'elevated']);
      }
    );

    it('compares for a story that the batch did not list', { timeout: 30_000 }, async () => {
      const { entry, extractBatch, addCardProp } = await setup();
      extractBatch([entry('Button'), entry('Card')]);

      addCardProp();
      const [, card] = extractBatch([entry('Button'), entry('Card')], [entry('Button')]);

      expect(card.props).toEqual(['label', 'elevated']);
    });

    it(
      'compares for a later story when the files of the batch did not join the program',
      { timeout: 30_000 },
      async () => {
        const { entry, extractBatch, files } = await setup();
        const entries = () => [entry('Button'), entry('Card')];
        extractBatch(entries());
        const project = manager.getProjectForFile(files['Button.stories.tsx']);
        const ensureFiles = project.ensureFiles.bind(project);
        vi.spyOn(project, 'ensureFiles').mockImplementation((given) => {
          const isBatchCall =
            given.includes(files['Card.tsx']) && given.includes(files['Button.tsx']);
          if (isBatchCall) {
            throw new Error('TypeScript dropped the program');
          }
          ensureFiles(given);
        });

        const [button, card] = extractBatch(entries());

        expect(card.comparisons).toBeGreaterThan(button.comparisons);
      }
    );

    it(
      'compares nothing more after heap pressure replaced the projects, which read the disk anew',
      { timeout: 30_000 },
      async () => {
        const { entry, extractBatch, addCardProp } = await setup();
        const entries = () => [entry('Button'), entry('Card'), entry('Icon')];
        extractBatch(entries());
        vi.spyOn(once, 'warn').mockImplementation(() => undefined);
        vi.spyOn(process, 'memoryUsage').mockReturnValueOnce({
          heapUsed: Number.POSITIVE_INFINITY,
        } as NodeJS.MemoryUsage);

        // The edit comes after the comparison of the batch, and before the new projects read.
        const [button, card, icon] = extractBatch(entries(), entries(), addCardProp);

        expect(card.props).toEqual(['label', 'elevated']);
        expect([card.comparisons, icon.comparisons]).toEqual([
          button.comparisons,
          button.comparisons,
        ]);
      }
    );
  });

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
