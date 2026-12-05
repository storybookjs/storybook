import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildImportStatements } from 'storybook/internal/csf-tools';

import { dedent } from 'ts-dedent';

import { cleanup, createTempDir, tsconfigJSON, writeFiles } from './componentMeta/test-helpers.ts';
import { type ComponentRef, type DocgenEngine, getComponents } from './getComponentImports.ts';
import { invalidateParser } from './reactDocgenTypescript.ts';
import { resolvePrimaryComponent, resolveStoryFileComponents } from './resolveComponents.ts';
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

  it('reads the import tag of a component a story renders but does not document', async () => {
    const { allComponents } = await resolve({
      'Tabs.tsx': dedent`
        import React from 'react';
        /** @import import { Tabs } from '@acme/ui/components'; */
        export const Tabs = (_props: { children?: React.ReactNode }) => <div />;
      `,
      'Button.tsx': dedent`
        import React from 'react';
        /**
         * A button.
         *
         * @import import { Button } from '@acme/ui/components';
         */
        export const Button = (_props: { children?: React.ReactNode }) => <button />;
      `,
      'Tabs.stories.tsx': dedent`
        import React from 'react';
        import { Button } from './Button';
        import { Tabs } from './Tabs';
        export default { component: Tabs };
        export const Default = { render: () => <Tabs><Button>Save</Button></Tabs> };
      `,
    });

    const button = allComponents.find((ref) => ref.componentName === 'Button');
    expect(button?.importOverride).toBe("import { Button } from '@acme/ui/components';");
    // Only the documented components carry their docs into the manifest.
    expect(button?.jsDoc).toBeUndefined();
    // The story snippet's imports, as the manifest builds them for a package named `@acme/ui`.
    expect(buildImportStatements({ refs: allComponents, packageName: '@acme/ui' })).toEqual([
      "import { Button, Tabs } from '@acme/ui/components';",
    ]);
  });

  it('reads the import tag of a rendered member of a namespace a barrel exports', async () => {
    const { allComponents } = await resolve({
      'Tabs.tsx': dedent`
        import React from 'react';
        /** @import import { Tabs } from '@acme/ui/components'; */
        export const Tabs = (_props: { children?: React.ReactNode }) => <div />;
      `,
      'parts.tsx': dedent`
        import React from 'react';
        /** @import import { Button } from '@acme/ui/components'; */
        export const Button = (_props: { children?: React.ReactNode }) => <button />;
      `,
      'lib.ts': `export * as UI from './parts';`,
      'Tabs.stories.tsx': dedent`
        import React from 'react';
        import { UI } from './lib';
        import { Tabs } from './Tabs';
        export default { component: Tabs };
        export const Default = { render: () => <Tabs><UI.Button>Save</UI.Button></Tabs> };
      `,
    });

    const button = allComponents.find((ref) => ref.componentName === 'UI.Button');
    expect(button?.importOverride).toBe("import { Button } from '@acme/ui/components';");
    expect(button?.jsDoc).toBeUndefined();
    // The story renders `UI.Button`, so the snippet keeps reading `Button` off `UI`.
    expect(buildImportStatements({ refs: allComponents, packageName: '@acme/ui' })).toEqual([
      "import * as UI from '@acme/ui/components';",
      "import { Tabs } from '@acme/ui/components';",
    ]);
  });

  it.each([
    {
      shape: 'when every member names the same source',
      closeTag: "/** @import import { Close } from '@acme/icons'; */",
      expected: [
        "import * as Icons from '@acme/icons';",
        "import { Tabs } from '@acme/ui/components';",
      ],
    },
    {
      shape: 'only when every member names one',
      closeTag: '',
      expected: [
        "import { Check, Close } from '@acme/ui';",
        "import { Tabs } from '@acme/ui/components';",
      ],
    },
  ])('moves a rendered namespace to the source its members name, $shape', async (testCase) => {
    const { allComponents } = await resolve({
      'Tabs.tsx': dedent`
        import React from 'react';
        /** @import import { Tabs } from '@acme/ui/components'; */
        export const Tabs = (_props: { children?: React.ReactNode }) => <div />;
      `,
      'icons.tsx': [
        "import React from 'react';",
        "/** @import import { Check } from '@acme/icons'; */",
        'export const Check = () => <svg />;',
        testCase.closeTag,
        'export const Close = () => <svg />;',
      ].join('\n'),
      'Tabs.stories.tsx': dedent`
        import React from 'react';
        import * as Icons from './icons';
        import { Tabs } from './Tabs';
        export default { component: Tabs };
        export const Default = { render: () => <Tabs><Icons.Check /><Icons.Close /></Tabs> };
      `,
    });

    expect(buildImportStatements({ refs: allComponents, packageName: '@acme/ui' })).toEqual(
      testCase.expected
    );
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
