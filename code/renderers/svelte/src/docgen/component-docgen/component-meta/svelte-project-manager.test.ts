// @vitest-environment node
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';

import { dirname, join } from 'pathe';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SvelteComponentMetaManager } from './svelte-project-manager.ts';

const require = createRequire(import.meta.url);

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

// Real files: TypeScript reads the disk through its own `fs`. `svelte` is linked in so svelte2tsx
// output resolves its imports.
function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'svelte-component-meta-'));
  roots.push(root);
  mkdirSync(join(root, 'node_modules'));
  symlinkSync(
    dirname(require.resolve('svelte/package.json')),
    join(root, 'node_modules', 'svelte'),
    'junction'
  );
  for (const [path, content] of Object.entries(files)) {
    write(join(root, path), content);
  }
  return root;
}

let tick = 0;
// Each write gets an mtime of its own, so a save inside the same millisecond still counts.
function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  const time = new Date(Date.now() + ++tick * 1000);
  utimesSync(path, time, time);
}

const component = (props: string) =>
  `<script lang="ts">\n  let { ...rest }: ${props} = $props();\n</script>\n`;

const TSCONFIG = JSON.stringify({ compilerOptions: { strict: true }, include: ['src'] });

const propNames = (componentMetaManager: SvelteComponentMetaManager, path: string) =>
  componentMetaManager.generateDocgen(path, { server: true }).props.map((prop) => prop.name);

describe('SvelteComponentMetaManager', () => {
  it('documents a save the file watcher has not reported yet', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Button.svelte': component('{ label: string }'),
    });
    const componentMetaManager = new SvelteComponentMetaManager();
    const button = join(root, 'src/Button.svelte');
    expect(propNames(componentMetaManager, button)).toEqual(['label']);

    write(button, component('{ label: string; size: string }'));

    expect(propNames(componentMetaManager, button)).toEqual(['label', 'size']);
  });

  it('documents a changed type file once the file watcher reports it', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/types.ts': 'export interface Props { label: string }\n',
      'src/Button.svelte': `<script lang="ts">\n  import type { Props } from './types';\n  let { ...rest }: Props = $props();\n</script>\n`,
    });
    const componentMetaManager = new SvelteComponentMetaManager();
    const button = join(root, 'src/Button.svelte');
    expect(propNames(componentMetaManager, button)).toEqual(['label']);

    const types = join(root, 'src/types.ts');
    write(types, 'export interface Props { label: string; size: string }\n');
    componentMetaManager.onFilesChanged([{ filePath: types, type: 'changed' }]);

    expect(propNames(componentMetaManager, button)).toEqual(['label', 'size']);
  });

  it('documents a component created after its program was built with its tsconfig', () => {
    const root = project({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, paths: { '#types': ['./src/types.ts'] } },
        include: ['src'],
      }),
      'src/types.ts': 'export interface IconProps { name: string }\n',
      'src/Button.svelte': component('{ label: string }'),
    });
    const componentMetaManager = new SvelteComponentMetaManager();
    expect(propNames(componentMetaManager, join(root, 'src/Button.svelte'))).toEqual(['label']);

    const icon = join(root, 'src/Icon.svelte');
    write(
      icon,
      `<script lang="ts">\n  import type { IconProps } from '#types';\n  let { ...rest }: IconProps = $props();\n</script>\n`
    );
    componentMetaManager.onFilesChanged([{ filePath: icon, type: 'created' }]);

    expect(propNames(componentMetaManager, icon)).toEqual(['name']);
  });

  it.each(['created', 'deleted and created again'])(
    'resolves a type import once its file is %s',
    (action) => {
      const root = project({
        'tsconfig.json': TSCONFIG,
        ...(action === 'created'
          ? {}
          : { 'src/types.ts': 'export interface Props { old: string }\n' }),
        'src/Button.svelte': `<script lang="ts">\n  import type { Props } from './types';\n  let { ...rest }: Props = $props();\n</script>\n`,
      });
      const componentMetaManager = new SvelteComponentMetaManager();
      const button = join(root, 'src/Button.svelte');
      const types = join(root, 'src/types.ts');
      propNames(componentMetaManager, button);
      if (action !== 'created') {
        unlinkSync(types);
        componentMetaManager.onFilesChanged([{ filePath: types, type: 'deleted' }]);
        expect(propNames(componentMetaManager, button)).toEqual([]);
      }

      write(types, 'export interface Props { label: string }\n');
      componentMetaManager.onFilesChanged([{ filePath: types, type: 'created' }]);

      expect(propNames(componentMetaManager, button)).toEqual(['label']);
    }
  );

  it('documents a component through a solution-style tsconfig and its references', () => {
    const root = project({
      'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './tsconfig.app.json' }] }),
      'tsconfig.app.json': JSON.stringify({
        compilerOptions: { strict: true, paths: { '#types': ['./src/types.ts'] } },
        include: ['src'],
      }),
      'src/types.ts': 'export interface IconProps { name: string }\n',
      'src/Icon.svelte': `<script lang="ts">\n  import type { IconProps } from '#types';\n  let { ...rest }: IconProps = $props();\n</script>\n`,
    });
    const componentMetaManager = new SvelteComponentMetaManager();

    expect(propNames(componentMetaManager, join(root, 'src/Icon.svelte'))).toEqual(['name']);
  });

  it('watches a type file outside the tsconfig directory that a story reaches', async () => {
    const root = project({
      'packages/shared/package.json': '{ "name": "shared" }',
      'packages/shared/types.ts': 'export interface Props { label: string }\n',
      'packages/app/tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, paths: { '#shared': ['../shared/types.ts'] } },
        include: ['src'],
      }),
      'packages/app/src/Button.svelte': `<script lang="ts">\n  import type { Props } from '#shared';\n  let { ...rest }: Props = $props();\n</script>\n`,
      'packages/app/src/Button.stories.ts': `import Button from './Button.svelte';\nexport default { component: Button };\n`,
    });
    const componentMetaManager = new SvelteComponentMetaManager();
    componentMetaManager.startWatching();
    try {
      const button = join(root, 'packages/app/src/Button.svelte');
      expect(propNames(componentMetaManager, button)).toEqual(['label']);

      write(
        join(root, 'packages/shared/types.ts'),
        'export interface Props { label: string; size: string }\n'
      );

      await vi.waitFor(
        () => expect(propNames(componentMetaManager, button)).toEqual(['label', 'size']),
        {
          timeout: 3000,
        }
      );
    } finally {
      componentMetaManager.dispose();
    }
  });

  it('watches a type file outside the tsconfig directory that only a component no story imports reaches', async () => {
    const root = project({
      'packages/shared/package.json': '{ "name": "shared" }',
      'packages/shared/types.ts': 'export interface Props { label: string }\n',
      'packages/app/tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, paths: { '#shared': ['../shared/types.ts'] } },
        include: ['src'],
      }),
      'packages/app/src/Button.svelte': `<script lang="ts">\n  import type { Props } from '#shared';\n  let { ...rest }: Props = $props();\n</script>\n`,
    });
    const componentMetaManager = new SvelteComponentMetaManager();
    componentMetaManager.startWatching();
    try {
      const button = join(root, 'packages/app/src/Button.svelte');
      expect(propNames(componentMetaManager, button)).toEqual(['label']);

      write(
        join(root, 'packages/shared/types.ts'),
        'export interface Props { label: string; size: string }\n'
      );

      await vi.waitFor(
        () => expect(propNames(componentMetaManager, button)).toEqual(['label', 'size']),
        {
          timeout: 3000,
        }
      );
    } finally {
      componentMetaManager.dispose();
    }
  });

  it('documents a component its tsconfig does not include', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Button.svelte': component('{ label: string }'),
      'other/Outside.svelte': component('{ title: string }'),
    });
    const componentMetaManager = new SvelteComponentMetaManager();

    expect(propNames(componentMetaManager, join(root, 'other/Outside.svelte'))).toEqual(['title']);
  });

  it('documents a component in a project without a tsconfig', () => {
    const root = project({ 'src/Button.svelte': component('{ label: string }') });
    const componentMetaManager = new SvelteComponentMetaManager();

    expect(propNames(componentMetaManager, join(root, 'src/Button.svelte'))).toEqual(['label']);
  });
});

describe('library props in the server docgen', () => {
  const docgenOf = (files: Record<string, string>, path: string) => {
    const root = project({ 'tsconfig.json': TSCONFIG, ...files });
    return new SvelteComponentMetaManager().generateDocgen(join(root, path), { server: true });
  };

  it('drops the attribute props of a union of library types, as `WithoutChild<CalendarRootProps>` gives', () => {
    const docgen = docgenOf(
      {
        'src/lib.d.ts': `import type { HTMLAttributes } from 'svelte/elements';\ntype Div = Omit<HTMLAttributes<HTMLDivElement>, 'children'>;\ntype Snippets = { child?: () => void };\nexport type RootProps = ({ type: 'single'; value?: string } & Snippets & Div) | ({ type: 'multiple'; value?: string[] } & Snippets & Div);\n`,
        // shadcn-svelte's helper, which distributes over the union.
        'src/utils.ts': `export type WithoutChild<T> = T extends { child?: any } ? Omit<T, 'child'> : T;\n`,
        'src/Calendar.svelte': `<script lang="ts">\n  import type { RootProps } from './lib';\n  import type { WithoutChild } from './utils';\n  let { ...rest }: WithoutChild<RootProps> = $props();\n</script>\n`,
      },
      'src/Calendar.svelte'
    );

    expect(docgen.props.map((prop) => prop.name)).toEqual(['type', 'value']);
    expect(docgen.omittedTypes).toMatchInlineSnapshot(`
      [
        "(Omit<{ type: "single"; value?: string | undefined; } & Snippets & Div, "child"> | Omit<{ type: "multiple"; value?: string[] | undefined; } & Snippets & Div, "child">)",
      ]
    `);
  });

  it('reads the type params of a Svelte 4 `$$Generic`', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/List.svelte': `<script lang="ts">\n  type T = $$Generic<string>;\n  export let items: T[] = [];\n</script>\n`,
    });
    const path = join(root, 'src/List.svelte');
    const docgen = new SvelteComponentMetaManager().generateDocgen(path, { server: true });

    expect(docgen.typeParams).toBe('T extends string');
  });
});

describe('SvelteComponentMetaManager program rooted on the stories', () => {
  const fromModule = (specifier: string) =>
    `<script lang="ts">\n  import type { Props } from '${specifier}';\n  let { ...rest }: Props = $props();\n</script>\n`;
  const tsconfig = (compilerOptions: object, rest: object = { include: ['src'] }) =>
    JSON.stringify({ compilerOptions: { strict: true, ...compilerOptions }, ...rest });
  const labelType = (
    files: Record<string, string>,
    docgenTsconfig?: string,
    path = 'Button',
    previewFile?: string
  ) => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'types/props.ts': 'export interface Props { label: string }\n',
      [`src/${path}.stories.ts`]: `import C from './${path}.svelte';\nexport default { component: C };\n`,
      ...files,
    });
    const manager = new SvelteComponentMetaManager(
      docgenTsconfig === 'path' ? join(root, 'tsconfig.json') : docgenTsconfig,
      previewFile && join(root, previewFile)
    );
    const docgen = manager.generateDocgen(join(root, `src/${path}.svelte`), { server: true });
    return docgen.props.find((prop) => prop.name === 'label')?.type?.type ?? 'missing';
  };

  it.each([
    [undefined, 'missing'],
    ['full', 'string'],
    ['path', 'string'],
  ])(
    'with docgenTsconfig %s, sees a `declare global` in a .ts file nothing imports: %s',
    (value, expected) => {
      expect(
        labelType(
          {
            'src/augment.ts': 'export {};\ndeclare global { interface Props { label: string } }\n',
            'src/Button.svelte': component('Props'),
          },
          value
        )
      ).toBe(expected);
    }
  );

  it.each([
    [
      '`paths`',
      {
        'tsconfig.json': tsconfig({ paths: { '#types': ['./types/props.ts'] } }),
        'src/Button.svelte': fromModule('#types'),
      },
    ],
    [
      'a global type from a .d.ts file nothing imports',
      {
        'src/app.d.ts': 'interface AppProps { label: string }\n',
        'src/Button.svelte': component('AppProps'),
      },
    ],
  ])('keeps %s', (_setting, files) => {
    expect(labelType(files)).toBe('string');
  });

  it('sees a global type that the preview file reaches through a theme module', () => {
    expect(
      labelType(
        {
          'src/Button.svelte': component('Props'),
          'src/theme/globals.ts':
            'export {};\ndeclare global { interface Props { label: string } }\n',
          'src/theme/index.ts': "import './globals';\nexport const theme = {};\n",
          '.storybook/preview.ts':
            "import { theme } from '../src/theme';\nexport default { theme };\n",
        },
        undefined,
        'Button',
        '.storybook/preview.ts'
      )
    ).toBe('string');
  });

  it('sees an edit to a type file made while no import reached it', () => {
    const withImport = fromModule('./types');
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/types.ts': 'export interface Props { label: string }\n',
      'src/Button.svelte': withImport,
      'src/Button.stories.ts': `import Button from './Button.svelte';\nexport default { component: Button };\n`,
    });
    const manager = new SvelteComponentMetaManager();
    const button = join(root, 'src/Button.svelte');
    const types = join(root, 'src/types.ts');
    expect(propNames(manager, button)).toEqual(['label']);

    write(button, component('{ label: string }'));
    manager.onFilesChanged([{ filePath: button, type: 'changed' }]);
    expect(propNames(manager, button)).toEqual(['label']);
    write(types, 'export interface Props { label: string; size: string }\n');
    manager.onFilesChanged([{ filePath: types, type: 'changed' }]);
    write(button, withImport);
    manager.onFilesChanged([{ filePath: button, type: 'changed' }]);

    expect(propNames(manager, button)).toEqual(['label', 'size']);
  });

  it('documents a component once the only story that imported it stops importing it', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Button.svelte': component('{ label: string }'),
      'src/Card.svelte': component('{ title: string }'),
      'src/Button.stories.ts': `import Button from './Button.svelte';\nexport default { component: Button };\n`,
    });
    const manager = new SvelteComponentMetaManager();
    const story = join(root, 'src/Button.stories.ts');
    expect(propNames(manager, join(root, 'src/Card.svelte'))).toEqual(['title']);

    write(story, `export default { title: 'Button' };\n`);
    manager.onFilesChanged([{ filePath: story, type: 'changed' }]);

    expect(propNames(manager, join(root, 'src/Button.svelte'))).toEqual(['label']);
  });

  it('reads the props of another component it imports', () => {
    expect(
      labelType(
        {
          'src/Inner.svelte': component('{ label: string }'),
          'src/Wrapper.svelte': `<script lang="ts">\n  import type { ComponentProps } from 'svelte';\n  import Inner from './Inner.svelte';\n  let { ...rest }: ComponentProps<typeof Inner> = $props();\n</script>\n`,
        },
        undefined,
        'Wrapper'
      )
    ).toBe('string');
  });
});
