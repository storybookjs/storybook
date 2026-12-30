import { utimesSync, writeFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadCsf } from 'storybook/internal/csf-tools';

import { dedent } from 'ts-dedent';

import { cleanup, createTempDir, tsconfigJSON, writeFiles } from './componentMeta/test-helpers.ts';
import { type ComponentRef, type DocgenEngine, getComponents } from './getComponentImports.ts';
import { invalidateParser } from './reactDocgenTypescript.ts';
import {
  extractStorySnippets,
  resolvePrimaryComponent,
  resolveStoryFileComponents,
} from './resolveComponents.ts';
import { invalidateCache } from './utils.ts';

vi.mock('./getComponentImports.ts', { spy: true });

let tempDir: string | undefined;

afterEach(() => {
  vi.restoreAllMocks();
  invalidateCache();
  invalidateParser();
  if (tempDir) {
    cleanup(tempDir);
    tempDir = undefined;
  }
});

// Two components behind one namespace, so the engines cannot fall back to the only component.
const givenBarrelProject = (stories: string) => {
  tempDir = createTempDir('resolve-components');
  // react-docgen-typescript reads the tsconfig of the working directory.
  vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
  return writeFiles(tempDir, {
    'tsconfig.json': tsconfigJSON(),
    'ui.tsx': dedent`
      import React from 'react';
      export const Icon = (_props: { glyph: string }) => <i />;
      export const Button = (_props: { label: string }) => <button />;
    `,
    'lib.ts': `export * as UI from './ui';`,
    'Button.stories.tsx': stories,
  });
};

// The display name the engine documented for a component ref.
const docName = (engine: DocgenEngine, ref: ComponentRef | undefined) =>
  engine === 'react-docgen'
    ? ref?.reactDocgen?.type === 'success'
      ? ref.reactDocgen.data.displayName
      : undefined
    : ref?.reactDocgenTypescript?.displayName;

describe('resolveStoryFileComponents', () => {
  it.each<DocgenEngine>(['react-docgen', 'react-docgen-typescript'])(
    'documents a component a barrel exports as a namespace member and keeps its import, with %s',
    { timeout: 30_000 },
    async (docgenEngine) => {
      const files = givenBarrelProject(dedent`
        import { UI } from './lib';
        export default { component: UI.Button, subcomponents: { Icon: UI.Icon } };
        export const Primary = {};
      `);

      const resolved = await resolveStoryFileComponents({
        storyPath: files['Button.stories.tsx'],
        title: 'Button',
        docgenEngine,
      });

      expect(docName(docgenEngine, resolved.component)).toBe('Button');
      expect(docName(docgenEngine, resolved.subcomponents[0]?.component)).toBe('Icon');
      expect(resolved.component).toMatchObject({
        importId: './lib',
        importName: 'UI',
        path: files['lib.ts'],
      });
    }
  );

  it.each<DocgenEngine>(['react-docgen', 'react-docgen-typescript'])(
    'documents the file a `storybook` export condition points at, with %s',
    { timeout: 30_000 },
    async (docgenEngine) => {
      tempDir = createTempDir('resolve-components');
      vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'package.json': JSON.stringify({
          name: 'app',
          private: true,
          imports: { '#ui': { storybook: './src/ui.tsx', default: './dist/ui.tsx' } },
        }),
        'src/ui.tsx': dedent`
          import React from 'react';
          export const Button = (_props: { label: string }) => <button />;
        `,
        'dist/ui.tsx': dedent`
          import React from 'react';
          export const Button = (_props: { built: boolean }) => <button />;
        `,
        'Button.stories.tsx': dedent`
          import { Button } from '#ui';
          export default { component: Button };
          export const Primary = {};
        `,
      });

      const resolved = await resolveStoryFileComponents({
        storyPath: files['Button.stories.tsx'],
        title: 'Button',
        docgenEngine,
      });

      const props =
        docgenEngine === 'react-docgen'
          ? resolved.component?.reactDocgen?.type === 'success'
            ? resolved.component.reactDocgen.data.props
            : undefined
          : resolved.component?.reactDocgenTypescript?.props;
      expect(Object.keys(props ?? {})).toEqual(['label']);
    }
  );

  // Base UI's layout: a namespace over a parts module that renames each component it re-exports.
  const givenPartsProject = (stories: string) => {
    tempDir = createTempDir('resolve-components');
    vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
    return writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'acc/AccordionHeader.tsx': dedent`
        import React from 'react';
        export const AccordionHeader = (_props: { level: number }) => <h3 />;
      `,
      'acc/AccordionRoot.tsx': dedent`
        import React from 'react';
        export const AccordionRoot = (_props: { multiple: boolean }) => <div />;
      `,
      'acc/index.parts.ts': dedent`
        export { AccordionHeader as Header } from './AccordionHeader';
        export { AccordionRoot as Root } from './AccordionRoot';
      `,
      'acc/index.ts': `export * as Accordion from './index.parts';`,
      'Accordion.stories.tsx': stories,
    });
  };

  it.each<DocgenEngine>(['react-docgen', 'react-docgen-typescript'])(
    'documents a member that a parts module renames, with %s',
    { timeout: 30_000 },
    async (docgenEngine) => {
      const files = givenPartsProject(dedent`
        import { Accordion } from './acc';
        export default { component: Accordion.Root };
        export const Primary = {};
      `);

      const resolved = await resolveStoryFileComponents({
        storyPath: files['Accordion.stories.tsx'],
        title: 'Accordion',
        docgenEngine,
      });

      expect(docName(docgenEngine, resolved.component)).toBe('AccordionRoot');
    }
  );

  it.each<DocgenEngine>(['react-docgen', 'react-docgen-typescript'])(
    'reports a member the namespace does not export instead of documenting another, with %s',
    { timeout: 30_000 },
    async (docgenEngine) => {
      const files = givenPartsProject(dedent`
        import { Accordion } from './acc';
        export default { component: Accordion.Nope };
        export const Primary = {};
      `);

      const resolved = await resolveStoryFileComponents({
        storyPath: files['Accordion.stories.tsx'],
        title: 'Accordion',
        docgenEngine,
      });

      const error =
        docgenEngine === 'react-docgen'
          ? resolved.component?.reactDocgen?.type === 'error'
            ? resolved.component.reactDocgen.error
            : undefined
          : resolved.component?.reactDocgenTypescriptError;
      expect(error).toMatchObject({ name: 'Component export not found' });
      expect(docName(docgenEngine, resolved.component)).toBeUndefined();
    }
  );

  it(
    'documents the same file as the import lines when `ui.js` sits next to `ui.tsx`',
    { timeout: 30_000 },
    async () => {
      tempDir = createTempDir('resolve-components');
      vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'ui.tsx': dedent`
          import React from 'react';
          export const Button = (_props: { label: string }) => <button />;
        `,
        'ui.js': dedent`
          import React from 'react';
          export const Button = (_props) => React.createElement('button');
        `,
        'Button.stories.tsx': dedent`
          import { Button } from './ui';
          export default { component: Button };
          export const Primary = {};
        `,
      });

      const resolved = await resolveStoryFileComponents({
        storyPath: files['Button.stories.tsx'],
        title: 'Button',
        docgenEngine: 'react-docgen',
      });

      expect(resolved.component?.path).toBe(files['ui.js']);
      expect(
        resolved.component?.reactDocgen?.type === 'success'
          ? Object.keys(resolved.component.reactDocgen.data.props ?? {})
          : undefined
      ).toEqual([]);
    }
  );

  // A namespace named after one of its own components, as `export * as Menu` over a file that
  // exports `Menu` and `Item`.
  const givenMenuProject = (stories: string) => {
    tempDir = createTempDir('resolve-components');
    vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
    return writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'menu.tsx': dedent`
        import React from 'react';
        export const Menu = (_props: { open: boolean }) => <div />;
        export const Item = (_props: { value: string }) => <div />;
      `,
      'lib.ts': `export * as Menu from './menu';`,
      'Menu.stories.tsx': stories,
    });
  };

  it.each<[DocgenEngine, string]>([
    ['react-docgen', `import { Menu } from './lib';`],
    ['react-docgen-typescript', `import { Menu } from './lib';`],
    ['react-docgen', `import * as Menu from './menu';`],
    ['react-docgen-typescript', `import * as Menu from './menu';`],
  ])(
    'documents the member of a namespace that shares its name with another export, with %s and %s',
    { timeout: 30_000 },
    async (docgenEngine, importLine) => {
      const files = givenMenuProject(dedent`
        ${importLine}
        export default { component: Menu.Item, subcomponents: { Root: Menu.Menu } };
        export const Primary = {};
      `);

      const resolved = await resolveStoryFileComponents({
        storyPath: files['Menu.stories.tsx'],
        title: 'Menu',
        docgenEngine,
      });

      expect(docName(docgenEngine, resolved.component)).toBe('Item');
      expect(docName(docgenEngine, resolved.subcomponents[0]?.component)).toBe('Menu');
    }
  );

  it.each<DocgenEngine>(['react-docgen', 'react-docgen-typescript'])(
    'documents a component behind a tsconfig path only core resolves, with %s',
    { timeout: 30_000 },
    async (docgenEngine) => {
      tempDir = createTempDir('resolve-components');
      vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
      const files = writeFiles(tempDir, {
        // TypeScript 5.5 expands `${configDir}` to the folder of the tsconfig that extends this one.
        'tsconfig.base.json': JSON.stringify({
          compilerOptions: {
            jsx: 'react-jsx',
            strict: true,
            paths: { '@/*': ['${configDir}/src/*'] },
          },
        }),
        'tsconfig.json': JSON.stringify({ extends: './tsconfig.base.json' }),
        'src/ui.tsx': dedent`
          import React from 'react';
          export const Icon = (_props: { glyph: string }) => <i />;
          export const Button = (_props: { label: string }) => <button />;
        `,
        'Button.stories.tsx': dedent`
          import { Button } from '@/ui';
          export default { component: Button };
          export const Primary = {};
        `,
      });

      const resolved = await resolveStoryFileComponents({
        storyPath: files['Button.stories.tsx'],
        title: 'Button',
        docgenEngine,
      });

      expect(docName(docgenEngine, resolved.component)).toBe('Button');
      // React's own lookup cannot read `${configDir}`, so `path` falls back to core's file.
      expect(resolved.component).toMatchObject({
        importId: '@/ui',
        importName: 'Button',
        path: files['src/ui.tsx'],
      });
    }
  );

  it.each<DocgenEngine>(['react-docgen', 'react-docgen-typescript'])(
    'documents a component the meta reaches through a local object, with %s',
    { timeout: 30_000 },
    async (docgenEngine) => {
      const files = givenBarrelProject(dedent`
        import { Button, Icon } from './ui';
        const parts = { Button, Icon };
        export default { component: parts.Button, subcomponents: { Icon: parts.Icon } };
        export const Primary = {};
      `);

      const resolved = await resolveStoryFileComponents({
        storyPath: files['Button.stories.tsx'],
        title: 'Button',
        docgenEngine,
      });

      expect(docName(docgenEngine, resolved.component)).toBe('Button');
      expect(docName(docgenEngine, resolved.subcomponents[0]?.component)).toBe('Icon');
      expect(resolved.component?.componentName).toBe('Button');
      expect(resolved.subcomponents[0]?.component?.componentName).toBe('Icon');
    }
  );
});

describe('the docs of a component with react-component-meta', () => {
  const resolve = (files: Record<string, string>) => {
    tempDir = createTempDir('resolve-components-docs');
    const written = writeFiles(tempDir, { 'tsconfig.json': tsconfigJSON(), ...files });
    return resolveStoryFileComponents({
      storyPath: written['Tabs.stories.tsx'],
      title: 'Example/Tabs',
      docgenEngine: 'react-component-meta',
    });
  };

  it('reads the docblock on the declaration of the component and of each subcomponent', async () => {
    const { component, subcomponents } = await resolve({
      'Tabs.tsx': dedent`
        import React from 'react';
        /**
         * Tabs that switch between views.
         *
         * @summary for views
         * @import import { Tabs } from '@acme/tabs';
         */
        export const Tabs = (_props: { label: string }) => <div />;
        /** One tab. */
        export const Tab = (_props: { label: string }) => <button />;
      `,
      'Tabs.stories.tsx': dedent`
        import { Tabs, Tab } from './Tabs';
        export default { component: Tabs, subcomponents: { Tab } };
        export const Default = {};
      `,
    });

    expect(component).toMatchObject({
      jsDoc: {
        description: 'Tabs that switch between views.',
        tags: { summary: ['for views'], import: ["import { Tabs } from '@acme/tabs';"] },
      },
      importOverride: "import { Tabs } from '@acme/tabs';",
    });
    expect(subcomponents[0].component?.jsDoc).toEqual({
      name: 'Tab',
      description: 'One tab.',
      tags: {},
    });
  });

  it('reads the docblock on a member of a compound component, and imports it as the component', async () => {
    const { component } = await resolve({
      'Tabs.tsx': dedent`
        import React from 'react';
        /** The root of the tabs. */
        const Root = (_props: { label: string }) => <div />;
        /**
         * Tabs, as a compound component.
         *
         * @import import { Tabs } from '@acme/tabs';
         */
        export const Tabs = { Root };
      `,
      'Tabs.stories.tsx': dedent`
        import { Tabs } from './Tabs';
        export default { component: Tabs.Root };
        export const Default = {};
      `,
    });

    expect(component).toMatchObject({
      componentName: 'Tabs.Root',
      jsDoc: { description: 'The root of the tabs.', tags: {} },
      importOverride: "import { Tabs } from '@acme/tabs';",
    });
  });
});

describe('a workspace package that exports its source under a custom condition', () => {
  const tsconfig = (customConditions: string[]) =>
    tsconfigJSON({
      compilerOptions: {
        target: 'ES2020',
        module: 'ESNext',
        jsx: 'react-jsx',
        strict: true,
        esModuleInterop: true,
        moduleResolution: 'bundler',
        customConditions,
      },
    });

  // `@acme/ui` exports its source under `source` and its build under `types` and `default`, as a
  // workspace package does for the apps that bundle it from source. `@vendor/kit` is a third-party
  // package with a declaration file and no custom condition.
  const givenProject = (customConditions: string[], files: Record<string, string> = {}) => {
    tempDir = createTempDir('resolve-components-conditions');
    return writeFiles(tempDir, {
      'tsconfig.json': tsconfig(customConditions),
      'node_modules/@acme/ui/package.json': JSON.stringify({
        name: '@acme/ui',
        exports: {
          '.': { source: './src/index.ts', types: './lib/index.d.ts', default: './lib/index.js' },
        },
      }),
      'node_modules/@acme/ui/src/index.ts': `export * from './button';`,
      'node_modules/@acme/ui/src/button.tsx': dedent`
        import React from 'react';
        /** A button, documented in the source. */
        export const Button = (_props: { label: string }) => <button />;
      `,
      'node_modules/@acme/ui/lib/index.d.ts': `export * from './button';`,
      'node_modules/@acme/ui/lib/button.d.ts': dedent`
        /** A button, documented in the build. */
        export declare const Button: (_props: { label: string }) => JSX.Element;
      `,
      'node_modules/@acme/ui/lib/index.js': `export * from './button.js';`,
      'node_modules/@acme/ui/lib/button.js': `export const Button = () => null;`,
      'node_modules/@vendor/kit/package.json': JSON.stringify({
        name: '@vendor/kit',
        exports: { '.': { types: './index.d.ts', import: './index.js' } },
      }),
      'node_modules/@vendor/kit/index.d.ts': dedent`
        /** A badge from a third-party package. */
        export declare const Badge: (_props: { count: number }) => JSX.Element;
      `,
      'node_modules/@vendor/kit/index.js': `export const Badge = () => null;`,
      'Button.stories.tsx': dedent`
        import { Button } from '@acme/ui';
        export default { component: Button };
        export const Primary = {};
      `,
      'Badge.stories.tsx': dedent`
        import { Badge } from '@vendor/kit';
        export default { component: Badge };
        export const Primary = {};
      `,
      ...files,
    });
  };

  const resolve = (storyPath: string, docgenTsconfig?: string) =>
    resolveStoryFileComponents({
      storyPath,
      title: 'Button',
      docgenEngine: 'react-component-meta',
      docgenTsconfig,
    });

  it('documents the source that the customConditions of the tsconfig pick, with react-component-meta', async () => {
    const files = givenProject(['source']);

    const { component } = await resolve(files['Button.stories.tsx']);

    expect(component?.path).toBe(files['node_modules/@acme/ui/src/index.ts']);
    expect(component?.jsDoc?.description).toBe('A button, documented in the source.');
  });

  it('documents the build without customConditions, with react-component-meta', async () => {
    const files = givenProject([]);

    const { component } = await resolve(files['Button.stories.tsx']);

    expect(component?.path).toBe(files['node_modules/@acme/ui/lib/index.js']);
    expect(component?.jsDoc?.description).toBe('A button, documented in the build.');
  });

  it.each([[['source']], [[]]])(
    'keeps the runtime file of a package without the condition as its path, with customConditions %j',
    async (customConditions) => {
      const files = givenProject(customConditions);

      const { component } = await resolve(files['Badge.stories.tsx']);

      expect(component?.path).toBe(files['node_modules/@vendor/kit/index.js']);
      expect(component?.jsDoc?.description).toBe('A badge from a third-party package.');
    }
  );

  it('follows the customConditions of typescript.docgenTsconfig rather than the closest tsconfig', async () => {
    const files = givenProject(['source'], { 'tsconfig.docgen.json': tsconfig([]) });

    const { component } = await resolve(files['Button.stories.tsx'], files['tsconfig.docgen.json']);

    expect(component?.path).toBe(files['node_modules/@acme/ui/lib/index.js']);
    expect(component?.jsDoc?.description).toBe('A button, documented in the build.');
  });

  it('follows references of a solution-style typescript.docgenTsconfig to read customConditions', async () => {
    const files = givenProject([], {
      'tsconfig.solution.json': JSON.stringify({
        files: [],
        references: [{ path: './tsconfig.app.json' }],
      }),
      'tsconfig.app.json': tsconfig(['source']),
    });

    const { component } = await resolve(
      files['Button.stories.tsx'],
      files['tsconfig.solution.json']
    );

    expect(component?.path).toBe(files['node_modules/@acme/ui/src/index.ts']);
    expect(component?.jsDoc?.description).toBe('A button, documented in the source.');
  });

  it('follows an edited tsconfig for the same story file', async () => {
    const files = givenProject(['source']);
    // Keep one mtime across the edit, as a coarse filesystem clock can.
    const mtime = new Date(2020, 0, 1);
    utimesSync(files['tsconfig.json'], mtime, mtime);
    expect((await resolve(files['Button.stories.tsx'])).component?.jsDoc?.description).toBe(
      'A button, documented in the source.'
    );

    writeFileSync(files['tsconfig.json'], tsconfig([]));
    utimesSync(files['tsconfig.json'], mtime, mtime);

    const { component } = await resolve(files['Button.stories.tsx']);
    expect(component?.path).toBe(files['node_modules/@acme/ui/lib/index.js']);
    expect(component?.jsDoc?.description).toBe('A button, documented in the build.');
  });
});

describe('resolvePrimaryComponent', () => {
  beforeEach(() => {
    vi.mocked(getComponents).mockClear();
  });

  const givenStory = (story: string) => {
    tempDir = createTempDir('resolve-primary-component');
    const written = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'Button.tsx': dedent`
        import React from 'react';
        /** A button for the main action in a view. */
        export const Button = (_props: { label: string }) => <button />;
      `,
      'Icon.tsx': dedent`
        import React from 'react';
        /** An icon. */
        export const Icon = (_props: { glyph: string }) => <i />;
      `,
      'Button.stories.tsx': story,
    });
    const options = { storyPath: written['Button.stories.tsx'], title: 'Example/Button' };
    return {
      primary: () => resolvePrimaryComponent(options),
      full: () => resolveStoryFileComponents({ ...options, docgenEngine: 'react-component-meta' }),
    };
  };

  it('resolves only the component that meta.component imports, with the docs the full resolution reads', async () => {
    const { primary, full } = givenStory(dedent`
      import React from 'react';
      import { Button } from './Button';
      import { Icon } from './Icon';
      export default { component: Button, subcomponents: { Icon } };
      export const Default = { render: () => <Button label="A" /> };
    `);

    const { component } = await primary();
    expect(getComponents).not.toHaveBeenCalled();
    expect(component?.jsDoc).toEqual((await full()).component?.jsDoc);
    expect(component).toMatchObject({
      componentName: 'Button',
      jsDoc: { description: 'A button for the main action in a view.' },
    });
  });

  it('picks among the rendered components and subcomponents by title when the story file declares the meta component', async () => {
    const { primary, full } = givenStory(dedent`
      import React from 'react';
      import { Button } from './Button';
      import { Icon } from './Icon';
      const Wrapper = () => <div />;
      export default { component: Wrapper, subcomponents: { Button, Icon } };
      export const Default = {};
    `);

    const { component } = await primary();
    expect(getComponents).toHaveBeenCalled();
    expect(component).toEqual((await full()).component);
    expect(component?.jsDoc?.description).toBe('A button for the main action in a view.');
  });
});

describe('extractStorySnippets', () => {
  const extract = (source: string, withTemplate = false) => {
    const csf = loadCsf(source, { makeTitle: () => 'Example/Button' }).parse();
    return extractStorySnippets(csf, 'Button', undefined, undefined, withTemplate);
  };

  it('uses story-level parameters.docs.source.code over the generated snippet', () => {
    const { stories, imports } = extract(
      dedent`
        import React from 'react';
        import { Button } from './Button';
        import _Demo01 from './demo01';

        export default { title: 'Example/Button', component: Button };

        /** Renders the real demo snippet. */
        export const Demo01 = {
          render: () => <_Demo01 />,
          parameters: {
            docs: {
              source: {
                code: '<Button label="From demo01" />',
              },
            },
          },
        };
      `,
      true
    );

    expect(stories).toEqual([
      {
        id: 'example-button--demo-01',
        name: 'Demo 01',
        snippet: '<Button label="From demo01" />',
        description: 'Renders the real demo snippet.',
        summary: undefined,
      },
    ]);
    expect(imports).toEqual([]);
  });

  it('inherits meta-level parameters.docs.source.code and lets stories override or disable it', () => {
    const { stories } = extract(
      dedent`
        import React from 'react';
        import { Button } from './Button';

        export default {
          title: 'Example/Button',
          component: Button,
          parameters: {
            docs: {
              source: {
                code: '<Button label="From meta" />',
              },
            },
          },
        };

        export const Inherited = {};
        export const Overridden = {
          parameters: {
            docs: {
              source: {
                code: \`<Button label="From story" />\`,
              },
            },
          },
        };
        export const Disabled = {
          parameters: {
            docs: {
              source: {
                code: null,
              },
            },
          },
        };
      `,
      true
    );

    expect(stories.map(({ name, snippet, template }) => ({ name, snippet, template }))).toEqual([
      { name: 'Inherited', snippet: '<Button label="From meta" />', template: undefined },
      { name: 'Overridden', snippet: '<Button label="From story" />', template: undefined },
      { name: 'Disabled', snippet: undefined, template: undefined },
    ]);
  });

  it('warns and falls back to the derived snippet when parameters.docs.source.code is not statically resolvable', () => {
    const { stories } = extract(
      dedent`
        import React from 'react';
        import { Button } from './Button';

        declare function computeCode(): string;

        export default { title: 'Example/Button', component: Button };

        export const Dynamic = {
          args: { label: 'Click' },
          parameters: {
            docs: {
              source: {
                code: computeCode(),
              },
            },
          },
        };
      `,
      true
    );

    expect(stories).toHaveLength(1);
    expect(stories[0]?.snippet).toContain('<Button label="Click" />');
    expect(stories[0]?.template).toBeDefined();
    expect(stories[0]?.warning).toContain('`computeCode()`');
  });

  it('keeps story imports referenced by an authored snippet while dropping unused ones', () => {
    const { imports, needsFileImport } = extract(dedent`
      import React from 'react';
      import { fn } from 'storybook/test';
      import { Button } from './Button';
      import _UnusedDemo from './demo01';

      export default { title: 'Example/Button', component: Button };

      export const Primary = {
        args: { onClick: fn() },
        parameters: {
          docs: {
            source: {
              code: '<Button onClick={fn()} />',
            },
          },
        },
      };
    `);

    expect(needsFileImport).toBe(true);
    expect(imports).toEqual([
      { importId: 'storybook/test', importName: 'fn', localImportName: 'fn' },
    ]);
  });

  it('marks needsFileImport false when all authored snippets already declare their own imports', () => {
    const { stories, imports, needsFileImport } = extract(dedent`
      import React from 'react';
      import { Button } from './Button';

      export default { title: 'Example/Button', component: Button };

      export const SelfContained = {
        parameters: {
          docs: {
            source: {
              code: "import { Button } from '@acme/ui';\\n\\nexport const Example = () => <Button />;",
            },
          },
        },
      };
    `);

    expect(needsFileImport).toBe(false);
    expect(imports).toEqual([]);
    expect(stories[0]?.snippet).toContain("import { Button } from '@acme/ui';");
  });
});
