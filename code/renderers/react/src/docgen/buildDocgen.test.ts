import * as path from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { once } from 'storybook/internal/node-logger';
import type { IndexEntry } from 'storybook/internal/types';
import { dedent } from 'ts-dedent';

import { ComponentMetaManager } from '../componentManifest/componentMeta/ComponentMetaManager.ts';
import type { ComponentDoc } from '../componentManifest/componentMeta/componentMetaExtractor.ts';
import {
  cleanup,
  createTempDir,
  tsconfigJSON,
  writeFiles,
} from '../componentManifest/componentMeta/test-helpers.ts';
import { resolveStoryFileComponents } from '../componentManifest/resolveComponents.ts';
import { loadTestTypeScript } from '@storybook/component-meta-typescript/testing';
import {
  buildDocgenPayload,
  buildDocgenPayloads,
  extractArgTypesFromComponentMeta,
} from './buildDocgen.ts';

vi.mock('../componentManifest/resolveComponents.ts', { spy: true });

const typescript = await loadTestTypeScript();

let tempDir: string | undefined;
let componentMetaManager: ComponentMetaManager | undefined;

function makeStoryIndexEntry(importPath: string, title: string): IndexEntry {
  const componentId = title.split('/').at(-1)!.replace(/\s+/g, '').toLowerCase();
  return {
    id: `${componentId}--primary`,
    name: 'Primary',
    title,
    type: 'story',
    subtype: 'story',
    importPath,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  componentMetaManager?.dispose();
  componentMetaManager = undefined;
  if (tempDir) {
    cleanup(tempDir);
    tempDir = undefined;
  }
});

describe('buildDocgenPayload', () => {
  it(
    'extracts name, description, props, argTypes, and a snippet for one component',
    { timeout: 30_000 },
    async () => {
      tempDir = createTempDir('docgen-build');

      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'Button.tsx': dedent`
          import React from 'react';
          /**
           * A clickable button.
           * @summary The primary action button.
           */
          export const Button = (
            _props: { label: string; disabled?: boolean } & React.ComponentProps<'button'>
          ) => <button />;
        `,
        'Button.stories.tsx': dedent`
          import { Button } from './Button';
          export default { component: Button, title: 'Forms/Button' };
          export const Primary = () => <Button label="hi" />;
        `,
      });

      componentMetaManager = new ComponentMetaManager(typescript);
      const importPath = files['Button.stories.tsx'];

      const payload = await buildDocgenPayload(
        { entry: makeStoryIndexEntry(importPath, 'Forms/Button') },
        {
          componentMetaManager,
          resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
        }
      );

      expect(payload).toBeDefined();
      expect(payload!.id).toBe('button');
      expect(payload!.name).toBe('Button');
      expect(payload!.path).toBe(importPath);
      expect(payload!.description).toContain('clickable button');
      expect(payload!.summary).toBe('The primary action button.');
      const meta = payload!.reactComponentMeta as ComponentDoc | undefined;
      expect(Object.keys(meta?.props ?? {}).sort()).toEqual(['disabled', 'label']);
      expect(meta?.props.label.required).toBe(true);
      // Docgen payloads must stay portable: no absolute paths from the build machine.
      expect(path.isAbsolute(meta?.filePath ?? '')).toBe(false);
      expect(path.isAbsolute(meta?.props.label.parent?.fileName ?? '')).toBe(false);
      expect(meta?.props.label.declarations?.every((d) => !path.isAbsolute(d.fileName))).toBe(true);
      expect(meta?.hiddenProps).not.toHaveLength(0);
      expect(meta?.hiddenProps?.some((hidden) => path.isAbsolute(hidden.fileName))).toBe(false);
      expect(payload!.argTypes?.label).toMatchObject({
        name: 'label',
        type: { name: 'string', required: true },
      });
      expect(payload!.argTypes?.disabled).toMatchObject({
        name: 'disabled',
        type: { name: 'boolean', required: false },
      });
    }
  );

  it('keeps string defaults quoted once in argTypes', { timeout: 30_000 }, async () => {
    tempDir = createTempDir('docgen-build');

    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = ({ label = 'a', size = "small" }: { label?: string; size?: 'small' | 'large' }) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import { Button } from './Button';
        export default { component: Button, title: 'Forms/Button' };
        export const Primary = () => <Button />;
      `,
    });

    componentMetaManager = new ComponentMetaManager(typescript);

    const payload = await buildDocgenPayload(
      { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Forms/Button') },
      {
        componentMetaManager,
        resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
      }
    );

    expect(payload!.argTypes?.label.table?.defaultValue).toEqual({ summary: "'a'" });
    expect(payload!.argTypes?.size.table?.defaultValue).toEqual({ summary: '"small"' });
  });

  it(
    'shows a default the checker cannot resolve as written, not as a string',
    { timeout: 30_000 },
    async () => {
      tempDir = createTempDir('docgen-build');

      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'imported.js': `export const imported = 'imported-value';`,
        'Button.tsx': dedent`
          import React from 'react';
          // @ts-ignore a JS module the project does not type-check
          import { imported } from './imported';
          export const Button = ({ label = imported }: { label?: string }) => <button />;
        `,
        'Button.stories.tsx': dedent`
          import { Button } from './Button';
          export default { component: Button, title: 'Forms/Button' };
          export const Primary = () => <Button />;
        `,
      });

      componentMetaManager = new ComponentMetaManager(typescript);

      const payload = await buildDocgenPayload(
        { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Forms/Button') },
        {
          componentMetaManager,
          resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
        }
      );

      expect(payload!.argTypes?.label.table?.defaultValue).toEqual({ summary: 'imported' });
    }
  );

  it.each([
    {
      name: 'string[]',
      input: { name: 'string[]', element: { name: 'string' } },
      expected: {
        type: { name: 'array', raw: 'string[]', value: { name: 'string' } },
        summary: 'string[]',
      },
    },
    {
      name: 'readonly string[]',
      input: { name: 'readonly string[]', element: { name: 'string' } },
      expected: {
        type: { name: 'array', raw: 'readonly string[]', value: { name: 'string' } },
        summary: 'readonly string[]',
      },
    },
    {
      name: 'string[] | null',
      input: { name: 'string[] | null', element: { name: 'string' } },
      expected: {
        type: { name: 'array', raw: 'string[] | null', value: { name: 'string' } },
        summary: 'string[] | null',
      },
    },
    {
      name: 'number[][]',
      input: { name: 'number[][]', element: { name: 'number[]', element: { name: 'number' } } },
      expected: {
        type: {
          name: 'array',
          raw: 'number[][]',
          value: { name: 'array', raw: 'number[]', value: { name: 'number' } },
        },
        summary: 'number[][]',
      },
    },
    {
      name: '(string | number)[]',
      input: { name: '(string | number)[]', element: { name: 'string | number' } },
      expected: {
        type: {
          name: 'array',
          raw: '(string | number)[]',
          value: { name: 'other', value: 'string | number' },
        },
        summary: '(string | number)[]',
      },
    },
    {
      name: '("a" | "b")[]',
      input: {
        name: '("a" | "b")[]',
        element: { name: 'enum', raw: '"a" | "b"', value: [{ value: '"a"' }, { value: '"b"' }] },
      },
      expected: {
        type: {
          name: 'array',
          raw: '("a" | "b")[]',
          value: { name: 'enum', raw: '"a" | "b"', value: ['a', 'b'] },
        },
        summary: '("a" | "b")[]',
      },
    },
    {
      name: 'boolean[]',
      input: { name: 'boolean[]', element: { name: 'boolean' } },
      expected: {
        type: { name: 'array', raw: 'boolean[]', value: { name: 'boolean' } },
        summary: 'boolean[]',
      },
    },
    {
      name: '(() => void)[]',
      input: { name: '(() => void)[]', element: { name: '() => void' } },
      expected: {
        type: {
          name: 'array',
          raw: '(() => void)[]',
          value: { name: 'function', value: '() => void' },
        },
        summary: '(() => void)[]',
      },
    },
    {
      name: '"sm" | "md" | null',
      input: {
        name: 'enum',
        raw: '"sm" | "md" | null',
        value: [{ value: '"sm"' }, { value: '"md"' }, { value: 'null' }],
      },
      expected: {
        type: { name: 'enum', raw: '"sm" | "md" | null', value: ['sm', 'md', null] },
        summary: '"sm" | "md" | null',
      },
    },
    {
      name: 'boolean | null',
      input: {
        name: 'enum',
        raw: 'boolean | null',
        value: [{ value: 'true' }, { value: 'false' }, { value: 'null' }],
      },
      expected: {
        type: { name: 'enum', raw: 'boolean | null', value: [true, false, null] },
        summary: 'boolean | null',
      },
    },
    {
      name: '[string, number]',
      input: { name: '[string, number]' },
      expected: { type: { name: 'other', value: '[string, number]' }, summary: '[string, number]' },
    },
  ])('converts a $name prop to argTypes', ({ input, expected }) => {
    const argType = extractArgTypesFromComponentMeta({
      exportName: 'List',
      filePath: '/List.tsx',
      props: {
        items: { name: 'items', required: false, description: '', defaultValue: null, type: input },
      },
    })?.items;

    expect({ type: argType?.type, summary: argType?.table?.type?.summary }).toEqual({
      type: { required: false, ...expected.type },
      summary: expected.summary,
    });
  });

  it('gives a real array prop the array type', { timeout: 30_000 }, async () => {
    tempDir = createTempDir('docgen-build');

    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'List.tsx': dedent`
        import React from 'react';
        export const List = (_props: { items: string[]; tags?: string[] }) => <ul />;
      `,
      'List.stories.tsx': dedent`
        import { List } from './List';
        export default { component: List, title: 'Data/List' };
        export const Primary = () => <List items={[]} />;
      `,
    });

    componentMetaManager = new ComponentMetaManager(typescript);

    const payload = await buildDocgenPayload(
      { entry: makeStoryIndexEntry(files['List.stories.tsx'], 'Data/List') },
      {
        componentMetaManager,
        resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
      }
    );

    expect(payload!.argTypes?.items.type).toEqual({
      name: 'array',
      raw: 'string[]',
      value: { name: 'string' },
      required: true,
    });
    expect(payload!.argTypes?.tags.type).toEqual({
      name: 'array',
      raw: 'string[]',
      value: { name: 'string' },
      required: false,
    });
    expect(payload!.argTypes?.items.table?.type).toEqual({ summary: 'string[]' });
  });

  it(
    "offers cva's variants with null last, and a className of the component's own as text",
    { timeout: 30_000 },
    async () => {
      tempDir = createTempDir('docgen-build');

      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        // class-variance-authority's declarations (0.7), with `ClassValue` for clsx's.
        'node_modules/class-variance-authority/package.json': JSON.stringify({
          name: 'class-variance-authority',
          types: 'index.d.ts',
        }),
        'node_modules/class-variance-authority/index.d.ts': dedent`
          type ClassValue = string | null | undefined;
          type ClassProp = { class: ClassValue; className?: never } | { class?: never; className: ClassValue } | { class?: never; className?: never };
          type OmitUndefined<T> = T extends undefined ? never : T;
          type StringToBoolean<T> = T extends "true" | "false" ? boolean : T;
          export type VariantProps<Component extends (...args: any) => any> = Omit<OmitUndefined<Parameters<Component>[0]>, "class" | "className">;
          type ConfigSchema = Record<string, Record<string, ClassValue>>;
          type ConfigVariants<T extends ConfigSchema> = { [Variant in keyof T]?: StringToBoolean<keyof T[Variant]> | null | undefined };
          type Config<T> = T extends ConfigSchema ? { variants?: T; defaultVariants?: ConfigVariants<T> } : never;
          type Props<T> = T extends ConfigSchema ? ConfigVariants<T> & ClassProp : ClassProp;
          export declare const cva: <T>(base?: ClassValue, config?: Config<T>) => (props?: Props<T>) => string;
        `,
        'Button.tsx': dedent`
          import React from 'react';
          import { cva, type VariantProps } from 'class-variance-authority';

          type ClassValue = ClassValue[] | Record<string, unknown> | string | number | null | boolean | undefined;

          const buttonVariants = cva('', {
            variants: {
              variant: { default: '', outline: '' },
              inset: { true: '', false: '' },
            },
          });

          type ButtonProps = VariantProps<typeof buttonVariants> & { className?: ClassValue };
          export const Button = (props: ButtonProps) => <button />;
        `,
        'Button.stories.tsx': dedent`
          import { Button } from './Button';
          export default { component: Button, title: 'Forms/Button' };
          export const Primary = () => <Button />;
        `,
      });

      componentMetaManager = new ComponentMetaManager(typescript);

      const payload = await buildDocgenPayload(
        { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Forms/Button') },
        {
          componentMetaManager,
          resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
        }
      );

      // In cva `null` turns a variant off, where leaving it out falls back to its default.
      expect(payload!.argTypes?.variant.type).toMatchObject({
        name: 'enum',
        value: ['default', 'outline', null],
      });
      expect(payload!.argTypes?.inset.type).toMatchObject({
        name: 'enum',
        value: [true, false, null],
      });
      expect(payload!.argTypes?.className).toMatchObject({
        type: { name: 'string', required: false },
        table: { type: { summary: 'ClassValue' } },
      });
    }
  );

  it(
    "leaves React's own ref and key out of argTypes, like builder docgen did",
    { timeout: 30_000 },
    async () => {
      tempDir = createTempDir('docgen-build');

      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'Button.tsx': dedent`
          import React from 'react';
          export const Button = React.forwardRef<HTMLButtonElement, { label: string }>(
            (props, ref) => <button ref={ref} />
          );
        `,
        'Button.stories.tsx': dedent`
          import { Button } from './Button';
          export default { component: Button, title: 'Forms/Button' };
          export const Primary = () => <Button label="hi" />;
        `,
      });

      componentMetaManager = new ComponentMetaManager(typescript);

      const payload = await buildDocgenPayload(
        { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Forms/Button') },
        {
          componentMetaManager,
          resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
        }
      );

      expect(Object.keys(payload!.argTypes ?? {})).toEqual(['label']);
    }
  );

  it('returns undefined when the story file is missing', { timeout: 15_000 }, async () => {
    tempDir = createTempDir('docgen-build');
    componentMetaManager = new ComponentMetaManager(typescript);

    const payload = await buildDocgenPayload(
      {
        entry: makeStoryIndexEntry('does-not-exist.stories.tsx', 'Missing/Component'),
      },
      {
        componentMetaManager,
        resolvePath: (p) => path.join(tempDir!, p),
      }
    );

    expect(payload).toBeUndefined();
  });

  it('walks declared subcomponents into the subcomponents field', { timeout: 30_000 }, async () => {
    tempDir = createTempDir('docgen-build');

    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'Card.tsx': dedent`
          import React from 'react';
          export const Card = (_props: { title: string }) => <div />;
          export const CardHeader = (_props: { level?: number }) => <header />;
        `,
      'Card.stories.tsx': dedent`
          import { Card, CardHeader } from './Card';
          export default {
            component: Card,
            subcomponents: { CardHeader },
            title: 'Layout/Card',
          };
          // Render CardHeader so RCM can extract its props from the JSX.
          export const Default = () => (
            <Card title="x">
              <CardHeader level={1} />
            </Card>
          );
        `,
    });

    componentMetaManager = new ComponentMetaManager(typescript);

    const payload = await buildDocgenPayload(
      { entry: makeStoryIndexEntry(files['Card.stories.tsx'], 'Layout/Card') },
      {
        componentMetaManager,
        resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
      }
    );

    expect(payload).toBeDefined();
    expect(payload!.id).toBe('card');
    expect(payload!.name).toBe('Card');
    expect(payload!.subcomponents).toBeDefined();
    expect(Object.keys(payload!.subcomponents ?? {})).toEqual(['CardHeader']);
    const cardHeaderMeta = payload!.subcomponents?.CardHeader.reactComponentMeta as
      | ComponentDoc
      | undefined;
    expect(Object.keys(cardHeaderMeta?.props ?? {})).toContain('level');
    expect(payload!.subcomponents?.CardHeader.argTypes?.level).toMatchObject({
      name: 'level',
      type: { name: 'number', required: false },
    });
  });

  it(
    'documents a component and subcomponent a barrel exports as namespace members',
    { timeout: 30_000 },
    async () => {
      tempDir = createTempDir('docgen-build');

      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'ui.tsx': dedent`
          import React from 'react';
          export const Icon = (_props: { glyph: string }) => <i />;
          export const Button = (_props: { label: string }) => <button />;
        `,
        'lib.ts': `export * as UI from './ui';`,
        'Button.stories.tsx': dedent`
          import { UI } from './lib';
          export default { component: UI.Button, subcomponents: { Icon: UI.Icon }, title: 'Button' };
          export const Primary = {};
        `,
      });

      componentMetaManager = new ComponentMetaManager(typescript);

      const payload = await buildDocgenPayload(
        { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Button') },
        {
          componentMetaManager,
          resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
        }
      );

      expect(Object.keys(payload?.argTypes ?? {})).toEqual(['label']);
      expect(Object.keys(payload?.subcomponents?.Icon?.argTypes ?? {})).toEqual(['glyph']);
    }
  );

  it('extracts argTypes through React.memo', { timeout: 30_000 }, async () => {
    tempDir = createTempDir('docgen-build');

    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'Button.tsx': dedent`
        import React from 'react';
        function Button({ label, onClick }: { label: string; onClick: () => void }) {
          return <button onClick={onClick}>{label}</button>;
        }
        const MemoButton = React.memo(Button);
        export const component = MemoButton;
      `,
      'Button.stories.tsx': dedent`
        import { component } from './Button';
        export default { component, title: 'Forms/Button' };
        export const Primary = () => <component label="hi" onClick={() => {}} />;
      `,
    });

    componentMetaManager = new ComponentMetaManager(typescript);

    const payload = await buildDocgenPayload(
      { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Forms/Button') },
      {
        componentMetaManager,
        resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
      }
    );

    expect(Object.keys(payload!.argTypes ?? {}).sort()).toEqual(['label', 'onClick']);
    expect(payload!.argTypes?.label).toMatchObject({
      name: 'label',
      type: { name: 'string', required: true },
    });
    expect(payload!.argTypes?.onClick).toMatchObject({
      name: 'onClick',
      type: { name: 'function', required: true },
    });
  });

  it(
    'extracts JSDoc-typed argTypes through React.memo in a JavaScript component',
    { timeout: 30_000 },
    async () => {
      tempDir = createTempDir('docgen-build');

      // No tsconfig: a JavaScript project is served by the inferred project, which allows JS.
      const files = writeFiles(tempDir, {
        'Button.jsx': dedent`
          import React from 'react';

          /**
           * @param {object} props
           * @param {string} props.label
           * @param {() => void} props.onClick
           */
          function Button({ label, onClick }) {
            return <button onClick={onClick}>{label}</button>;
          }

          const MemoButton = React.memo(Button);
          export const component = MemoButton;
        `,
        'Button.stories.jsx': dedent`
          import { component } from './Button';
          export default { component, title: 'Forms/Button' };
          export const Primary = () => <component label="hi" onClick={() => {}} />;
        `,
      });

      componentMetaManager = new ComponentMetaManager(typescript);

      const payload = await buildDocgenPayload(
        { entry: makeStoryIndexEntry(files['Button.stories.jsx'], 'Forms/Button') },
        {
          componentMetaManager,
          resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
        }
      );

      expect(Object.keys(payload!.argTypes ?? {}).sort()).toEqual(['label', 'onClick']);
      expect(payload!.argTypes?.label).toMatchObject({
        name: 'label',
        type: { name: 'string', required: true },
      });
      expect(payload!.argTypes?.onClick).toMatchObject({
        name: 'onClick',
        type: { name: 'function', required: true },
      });
    }
  );
});

describe('buildDocgenPayloads', () => {
  const setup = (names: string[]) => {
    tempDir = createTempDir('docgen-batch');
    const dir = tempDir;
    writeFiles(
      dir,
      Object.fromEntries(
        names.flatMap((name) => [
          [
            `${name}.tsx`,
            `import React from 'react';\nexport const ${name} = (_props: { label: string }) => <div />;`,
          ],
          [
            `${name}.stories.tsx`,
            `import { ${name} } from './${name}';\nexport default { component: ${name}, title: '${name}' };\nexport const Primary = {};`,
          ],
        ])
      )
    );
    const manager = new ComponentMetaManager(typescript);
    componentMetaManager = manager;
    return {
      manager,
      inputs: names.map((name) => ({
        entry: makeStoryIndexEntry(`./${name}.stories.tsx`, name),
      })),
      context: { componentMetaManager: manager, resolvePath: (p: string) => path.join(dir, p) },
      file: (name: string) => path.join(dir, name),
    };
  };

  it(
    'gives every file of the inputs to its project at the first extraction',
    { timeout: 30_000 },
    async () => {
      const { manager, inputs, context, file } = setup(['Button', 'Card']);
      const batchExtract = manager.batchExtract.bind(manager);
      const heldAfterFirstExtraction: boolean[] = [];
      vi.spyOn(manager, 'batchExtract').mockImplementation((entries, batchFiles) => {
        batchExtract(entries, batchFiles);
        if (heldAfterFirstExtraction.length === 0) {
          const project = manager.getProjectForFile(file('Button.stories.tsx'));
          heldAfterFirstExtraction.push(
            ...['Card.stories.tsx', 'Card.tsx'].map((name) => project.hasSourceFile(file(name)))
          );
        }
      });

      const results = await buildDocgenPayloads(inputs, context);

      expect(heldAfterFirstExtraction).toEqual([true, true]);
      expect(results).toMatchObject([
        { status: 'fulfilled', value: { name: 'Button' } },
        { status: 'fulfilled', value: { name: 'Card' } },
      ]);
    }
  );

  it(
    'stops adding the batch`s files once holding them forced a heap-pressure recycle',
    { timeout: 30_000 },
    async () => {
      const { manager, inputs, context, file } = setup(['Button', 'Card', 'Icon']);
      vi.spyOn(once, 'warn').mockImplementation(() => undefined);
      vi.spyOn(process, 'memoryUsage').mockReturnValueOnce({
        heapUsed: Number.POSITIVE_INFINITY,
      } as NodeJS.MemoryUsage);

      const results = await buildDocgenPayloads(inputs, context);

      const project = manager.getProjectForFile(file('Icon.stories.tsx'));
      expect(project.hasSourceFile(file('Icon.tsx'))).toBe(true);
      expect(project.hasSourceFile(file('Button.tsx'))).toBe(false);
      expect(results.map((result) => result.status)).toEqual([
        'fulfilled',
        'fulfilled',
        'fulfilled',
      ]);
    }
  );

  it(
    'reads a story that no tsconfig includes with the tsconfig of the component its title names',
    { timeout: 30_000 },
    async () => {
      tempDir = createTempDir('docgen-outside');
      const dir = tempDir;
      // The tsconfig includes `src` only, and the component imports its props through a `paths`
      // alias that only it defines. The story has no `meta.component`, so the title picks it.
      writeFiles(dir, {
        'tsconfig.json': tsconfigJSON({
          compilerOptions: {
            target: 'ES2020',
            jsx: 'react-jsx',
            module: 'ESNext',
            moduleResolution: 'bundler',
            strict: true,
            paths: { '@/*': ['./src/*'] },
          },
          include: ['src'],
        }),
        'src/types.ts': 'export interface ChartProps { width: number; max?: number }',
        'src/Chart.tsx': dedent`
          import React from 'react';
          import type { ChartProps } from '@/types';
          export const Chart = (_props: ChartProps) => <div />;
        `,
        'stories/Chart.stories.tsx': dedent`
          import { Chart } from '../src/Chart';
          export default { title: 'Charts/Chart' };
          export const Primary = () => <Chart width={1} />;
        `,
      });
      componentMetaManager = new ComponentMetaManager(typescript);

      const [result] = await buildDocgenPayloads(
        [{ entry: makeStoryIndexEntry('./stories/Chart.stories.tsx', 'Charts/Chart') }],
        { componentMetaManager, resolvePath: (p) => path.join(dir, p) }
      );

      expect(
        result.status === 'fulfilled' ? Object.keys(result.value?.argTypes ?? {}).sort() : result
      ).toEqual(['max', 'width']);
    }
  );

  it('extracts every input when grouping the batch files fails', { timeout: 30_000 }, async () => {
    const { manager, inputs, context } = setup(['Button', 'Card']);
    vi.spyOn(manager, 'groupFilesByProject').mockImplementation(() => {
      throw new Error('TypeScript dropped the program');
    });

    const results = await buildDocgenPayloads(inputs, context);

    expect(results).toMatchObject([
      { status: 'fulfilled', value: { name: 'Button' } },
      { status: 'fulfilled', value: { name: 'Card' } },
    ]);
  });

  it(
    'documents the components that the stories of a batch import through one barrel as it documents each alone',
    { timeout: 30_000 },
    async () => {
      const names = ['Button', 'Card', 'Icon'];
      const { inputs, context, file } = setup(names);
      writeFiles(path.dirname(file('ui.ts')), {
        'ui.ts': names.map((name) => `export * from './${name}';`).join('\n'),
        ...Object.fromEntries(
          names.map((name) => [
            `${name}.stories.tsx`,
            `import { ${name} } from './ui';\nexport default { component: ${name}, title: '${name}' };\nexport const Primary = {};`,
          ])
        ),
      });

      // As the docgen worker extracts the components that are asked for together.
      const together = await buildDocgenPayloads(inputs, context);
      // They read through the same readers, which read the barrel once.
      const readers = vi
        .mocked(resolveStoryFileComponents)
        .mock.calls.map(([file]) => file.readers);
      expect(new Set(readers)).toEqual(new Set([expect.any(Function)]));
      const alone = [];
      for (const input of inputs) {
        alone.push(...(await buildDocgenPayloads([input], context)));
      }

      expect(together).toMatchObject(
        names.map((name) => ({ value: { name, argTypes: { label: { name: 'label' } } } }))
      );
      expect(together).toEqual(alone);
    }
  );

  it('parses the story file of a single input once', { timeout: 30_000 }, async () => {
    const { inputs, context } = setup(['Button', 'Card']);

    const results = await buildDocgenPayloads(inputs.slice(0, 1), context);

    expect(resolveStoryFileComponents).toHaveBeenCalledTimes(1);
    expect(results).toMatchObject([{ status: 'fulfilled', value: { name: 'Button' } }]);
  });

  it(
    'holds no parsed story file of another input while it extracts one',
    { timeout: 30_000 },
    async () => {
      setFlagsFromString('--expose-gc');
      const gc = runInNewContext('gc') as () => void;
      const { manager, inputs, context } = setup(['Button', 'Card', 'Icon']);
      const { resolveStoryFileComponents: resolve } = await vi.importActual<
        typeof import('../componentManifest/resolveComponents.ts')
      >('../componentManifest/resolveComponents.ts');
      const parsed: WeakRef<object>[] = [];
      vi.mocked(resolveStoryFileComponents).mockImplementation(async (options) => {
        const resolved = await resolve(options);
        parsed.push(new WeakRef(resolved.csf));
        // A `WeakRef` keeps its target alive until the current job ends.
        await new Promise((resolve) => setTimeout(resolve, 0));
        return resolved;
      });
      const batchExtract = manager.batchExtract.bind(manager);
      const heldDuringLastExtraction: number[] = [];
      vi.spyOn(manager, 'batchExtract').mockImplementation((entries, batchFiles) => {
        batchExtract(entries, batchFiles);
        if (entries[0].component?.importName === 'Icon') {
          vi.mocked(resolveStoryFileComponents).mockClear();
          gc();
          heldDuringLastExtraction.push(parsed.filter((ref) => ref.deref()).length);
        }
      });

      await buildDocgenPayloads(inputs, context);

      expect(heldDuringLastExtraction).toEqual([1]);
    }
  );
});
