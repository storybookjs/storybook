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

import { runWithDocgenBatchTrace, traceDocgenInput } from 'storybook/internal/common';

import type { LoadedDocgenTypeScript } from '@storybook/component-meta-typescript';
import { DOCGEN_TS_API, loadTestTypeScript } from '@storybook/component-meta-typescript/testing';
import { basename, dirname, join } from 'pathe';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Docgen } from '../svelte2tsx/generate-docgen.ts';
import { SvelteComponentMetaManager } from './svelte-project-manager.ts';

const require = createRequire(import.meta.url);

let typescript: LoadedDocgenTypeScript;
beforeAll(async () => {
  typescript = await loadTestTypeScript();
});

const roots: string[] = [];
// Windows takes more than the default 10 seconds to delete the 4,500 files of the megabyte test.
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}, 60_000);

const link = (root: string, packageName: string) => {
  const target = join(root, 'node_modules', packageName);
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(dirname(require.resolve(`${packageName}/package.json`)), target, 'junction');
};

const withContentMapper = (path: string, content: string) =>
  /^tsconfig.*\.json$/.test(basename(path))
    ? JSON.stringify({
        ...JSON.parse(content),
        contentMappers: [{ package: '@sveltejs/ts-content-mapper' }],
      })
    : content;

// Real files: TypeScript reads the disk through its own `fs`. `svelte` is linked in so svelte2tsx
// output resolves its imports.
function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'svelte-component-meta-'));
  roots.push(root);
  link(root, 'svelte');
  link(root, '@sveltejs/ts-content-mapper');
  for (const [path, content] of Object.entries(files)) {
    write(join(root, path), withContentMapper(path, content));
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
    const componentMetaManager = new SvelteComponentMetaManager(typescript);
    const button = join(root, 'src/Button.svelte');
    expect(propNames(componentMetaManager, button)).toEqual(['label']);

    write(button, component('{ label: string; size: string }'));

    expect(propNames(componentMetaManager, button)).toEqual(['label', 'size']);
  });

  it('keeps the declared order of the unions in JSDoc `@property` tags', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Amount.svelte': `<script>
  /**
   * @typedef {Object} Props
   * @property {number | string} [amount]
   * @property {boolean | null | 'auto'} [mode]
   */
  /** @type {Props} */
  let { amount = 1, mode = null } = $props();
</script>
`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);

    const { props } = componentMetaManager.generateDocgen(join(root, 'src/Amount.svelte'), {
      server: true,
    });

    expect(props.map((prop) => [prop.name, prop.type])).toEqual([
      ['amount', { type: 'union', types: [{ type: 'number' }, { type: 'string' }] }],
      [
        'mode',
        {
          type: 'union',
          types: [
            { type: 'boolean' },
            { type: 'literal', value: 'auto', text: '"auto"' },
            { type: 'null' },
          ],
        },
      ],
    ]);
  });

  it('lists the events in the order svelte2tsx declares them', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Legacy.svelte': `<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  const dispatch = createEventDispatcher<{ select: { id: number }; close: null }>();
</script>
<button on:click on:focus={() => dispatch('select', { id: 1 })}>x</button>
`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);

    const { events = [] } = componentMetaManager.generateDocgen(join(root, 'src/Legacy.svelte'), {
      server: true,
    });

    expect(events.map((event) => event.name)).toEqual(['select', 'close', 'click']);
  });

  it('documents a component and story created after the tsconfig was read, before the file watcher reports them', () => {
    const root = project({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, paths: { '#types': ['./src/types.ts'] } },
        include: ['src'],
      }),
      'src/types.ts': 'export interface CardProps { title: string }\n',
      'src/Button.svelte': component('{ label: string }'),
      'src/Button.stories.ts': `import C from './Button.svelte';\nexport default { component: C };\n`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);
    componentMetaManager.generateDocgen(
      join(root, 'src/Button.svelte'),
      { server: true },
      join(root, 'src/Button.stories.ts')
    );

    write(
      join(root, 'src/Card.svelte'),
      `<script lang="ts">\n  import type { CardProps } from '#types';\n  let { ...rest }: CardProps = $props();\n</script>\n`
    );
    write(
      join(root, 'src/Card.stories.ts'),
      `import C from './Card.svelte';\nexport default { component: C };\n`
    );
    const docgen = componentMetaManager.generateDocgen(
      join(root, 'src/Card.svelte'),
      { server: true },
      join(root, 'src/Card.stories.ts')
    );

    expect(docgen.props.map((prop) => prop.name)).toEqual(['title']);
  });

  it('orders the literals of a union with no declared order by value, and trims the description', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Box.svelte': `<script lang="ts">
  const sizes = { xs: 1, lg: 2, md: 3 };
  interface Props {
    /**
     * Size of the box.
     *
     */
    size?: keyof typeof sizes;
  }
  let { size = 'md' }: Props = $props();
</script>
`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);

    const [size] = componentMetaManager.generateDocgen(join(root, 'src/Box.svelte'), {
      server: true,
    }).props;

    expect(size.description).toBe('Size of the box.');
    expect(size.type).toEqual({
      type: 'union',
      types: ['lg', 'md', 'xs'].map((value) => ({
        type: 'literal',
        value,
        text: JSON.stringify(value),
      })),
    });
  });

  it('keeps the members of a union in a conditional type in their branch', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Pick.svelte': `<script lang="ts" generics="T">
  let { value, either }: {
    value: T extends string ? 1 | null | undefined : 3;
    either: 'a' | (T extends string ? 1 | null : 3);
  } = $props();
</script>
`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);

    const { props } = componentMetaManager.generateDocgen(join(root, 'src/Pick.svelte'), {
      server: true,
    });

    expect(Object.fromEntries(props.map((prop) => [prop.name, prop.typeText]))).toEqual({
      value: 'T extends string ? 1 | null | undefined : 3',
      either: '"a" | (T extends string ? 1 | null : 3)',
    });
  });

  it('orders the types of a prop that the members of a union declare by their declarations', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Picker.svelte': `<script lang="ts" generics="T">
  interface Labels {
    kind: 'labels';
    options: string[];
  }
  interface Items {
    kind: 'items';
    options: T[];
  }
  let { ...rest }: Labels | Items = $props();
</script>
`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);

    const { props } = componentMetaManager.generateDocgen(join(root, 'src/Picker.svelte'), {
      server: true,
    });

    expect(props.find((prop) => prop.name === 'options')?.type).toEqual({
      type: 'union',
      types: [
        { type: 'array', text: 'string[]' },
        { type: 'array', text: 'T[]' },
      ],
    });
  });

  it('documents a changed type file once the file watcher reports it', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/types.ts': 'export interface Props { label: string }\n',
      'src/Button.svelte': `<script lang="ts">\n  import type { Props } from './types';\n  let { ...rest }: Props = $props();\n</script>\n`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);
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
    const componentMetaManager = new SvelteComponentMetaManager(typescript);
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
      const componentMetaManager = new SvelteComponentMetaManager(typescript);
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
    const componentMetaManager = new SvelteComponentMetaManager(typescript);

    expect(propNames(componentMetaManager, join(root, 'src/Icon.svelte'))).toEqual(['name']);
  });

  it('watches a type file outside the tsconfig directory once the component is documented', async () => {
    const root = project({
      'packages/shared/package.json': '{ "name": "shared" }',
      'packages/shared/types.ts': 'export interface Props { label: string }\n',
      'packages/app/tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, paths: { '#shared': ['../shared/types.ts'] } },
        include: ['src'],
      }),
      'packages/app/src/Button.svelte': `<script lang="ts">\n  import type { Props } from '#shared';\n  let { ...rest }: Props = $props();\n</script>\n`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);
    componentMetaManager.startWatching({ always: true });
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

  it.runIf(DOCGEN_TS_API === 'compiler')(
    'documents a component its tsconfig does not include',
    () => {
      const root = project({
        'tsconfig.json': TSCONFIG,
        'src/Button.svelte': component('{ label: string }'),
        'other/Outside.svelte': component('{ title: string }'),
      });
      const componentMetaManager = new SvelteComponentMetaManager(typescript);

      expect(propNames(componentMetaManager, join(root, 'other/Outside.svelte'))).toEqual([
        'title',
      ]);
    }
  );

  it.runIf(DOCGEN_TS_API === 'compiler')(
    'documents a component in a project without a tsconfig',
    () => {
      const root = project({ 'src/Button.svelte': component('{ label: string }') });
      const componentMetaManager = new SvelteComponentMetaManager(typescript);

      expect(propNames(componentMetaManager, join(root, 'src/Button.svelte'))).toEqual(['label']);
    }
  );

  it.runIf(DOCGEN_TS_API === 'native').each([
    ['no tsconfig', {}],
    ['a tsconfig that does not include it', { 'tsconfig.json': TSCONFIG }],
  ])('asks for the content mapper for a component with %s', (_, files: Record<string, string>) => {
    const root = project({ ...files, 'other/Button.svelte': component('{ label: string }') });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);

    expect(() => propNames(componentMetaManager, join(root, 'other/Button.svelte'))).toThrow(
      'add `"contentMappers": [{ "package": "@sveltejs/ts-content-mapper" }]` to the tsconfig.json that includes the component, or create one that does'
    );
  });

  it('reads a component with a chosen tsconfig named tsconfig.storybook-docgen.json', () => {
    const root = project({
      'tsconfig.storybook-docgen.json': TSCONFIG,
      'src/Button.svelte': component('{ label: string }'),
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript, {
      tsconfig: join(root, 'tsconfig.storybook-docgen.json'),
    });

    expect(propNames(componentMetaManager, join(root, 'src/Button.svelte'))).toEqual(['label']);
  });

  it('reads the components of two tsconfigs in one directory, each with its own', () => {
    const tsconfig = (include: string, label: string) =>
      JSON.stringify({
        compilerOptions: { strict: true, paths: { $label: [label] } },
        include: [include],
      });
    const root = project({
      'tsconfig.json': JSON.stringify({
        files: [],
        references: [{ path: './tsconfig.app.json' }, { path: './tsconfig.lib.json' }],
      }),
      'tsconfig.app.json': tsconfig('app', './app/label.ts'),
      'tsconfig.lib.json': tsconfig('lib', './lib/label.ts'),
      'app/label.ts': 'export type Label = { app: string };',
      'lib/label.ts': 'export type Label = { lib: string };',
      'app/Button.svelte': `<script lang="ts">\n  import type { Label } from '$label';\n  let { ...rest }: Label = $props();\n</script>\n`,
      'lib/Button.svelte': `<script lang="ts">\n  import type { Label } from '$label';\n  let { ...rest }: Label = $props();\n</script>\n`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);

    expect(propNames(componentMetaManager, join(root, 'app/Button.svelte'))).toEqual(['app']);
    expect(propNames(componentMetaManager, join(root, 'lib/Button.svelte'))).toEqual(['lib']);
  });

  it.runIf(DOCGEN_TS_API === 'native')('reports a template the content mapper cannot read', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Button.svelte': `${component('{ label: string }')}{#if label}<button>{label}</div>{/if}\n`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);

    expect(() => propNames(componentMetaManager, join(root, 'src/Button.svelte'))).toThrow(
      'The Svelte content mapper could not read'
    );
  });

  it.runIf(DOCGEN_TS_API === 'native')(
    'reports a script with a syntax error, and documents it once it is fixed',
    () => {
      const root = project({
        'tsconfig.json': TSCONFIG,
        'src/Button.svelte': `<script lang="ts">\n  let { label }: { label: string = $props();\n</script>\n`,
      });
      const componentMetaManager = new SvelteComponentMetaManager(typescript);
      const button = join(root, 'src/Button.svelte');

      expect(() => propNames(componentMetaManager, button)).toThrow(
        'The Svelte content mapper could not read'
      );

      write(button, component('{ label: string }'));

      expect(propNames(componentMetaManager, button)).toEqual(['label']);
    }
  );

  it('documents a bigint constant default value', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Counter.svelte': `<script lang="ts">
  const INITIAL = 123n;
  let { id = INITIAL }: { id?: bigint } = $props();
</script>
`,
    });
    const componentMetaManager = new SvelteComponentMetaManager(typescript);
    const [prop] = componentMetaManager.generateDocgen(join(root, 'src/Counter.svelte'), {
      server: true,
    }).props;

    expect(prop).toMatchObject({ name: 'id', defaultValue: { text: '123n' } });
  });

  it.runIf(DOCGEN_TS_API === 'native')(
    'asks for the content mapper when the tsconfig has none',
    () => {
      const root = project({ 'src/Button.svelte': component('{ label: string }') });
      write(join(root, 'tsconfig.json'), TSCONFIG);
      const componentMetaManager = new SvelteComponentMetaManager(typescript);

      expect(() => propNames(componentMetaManager, join(root, 'src/Button.svelte'))).toThrow(
        'the tsconfig.json that includes the component'
      );
    }
  );
});

// `shared` is outside the tsconfig's `include`, so its files are in the program only because a
// component imports them.
describe('SvelteComponentMetaManager checks the files a component imports on each request', () => {
  const importing = (specifier: string) =>
    `<script lang="ts">\n  import type { Props } from '${specifier}';\n  let { ...rest }: Props = $props();\n</script>\n`;
  const edited = 'export interface Props { label: string; size: string }\n';
  const setUp = (files: Record<string, string> = {}) => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'shared/types.ts': 'export interface Props { label: string }\n',
      'src/Button.svelte': importing('../shared/types'),
      ...files,
    });
    return {
      root,
      manager: new SvelteComponentMetaManager(typescript),
      button: join(root, 'src/Button.svelte'),
    };
  };

  it('sees a type file created, edited, deleted and created again', () => {
    const { root, manager, button } = setUp({ 'src/Button.svelte': importing('../shared/props') });
    const props = join(root, 'shared/props.ts');
    expect(propNames(manager, button)).toEqual([]);

    write(props, 'export interface Props { label: string }\n');
    expect(propNames(manager, button)).toEqual(['label']);

    write(props, edited);
    expect(propNames(manager, button)).toEqual(['label', 'size']);

    unlinkSync(props);
    expect(propNames(manager, button)).toEqual([]);

    write(props, edited);
    expect(propNames(manager, button)).toEqual(['label', 'size']);
  });

  it('sees an edit to a type file that the program of another tsconfig read first', () => {
    const { root, manager, button } = setUp({
      'other/tsconfig.json': TSCONFIG,
      'other/src/Card.svelte': importing('../../shared/types'),
    });
    const card = join(root, 'other/src/Card.svelte');
    expect(propNames(manager, button)).toEqual(['label']);
    expect(propNames(manager, card)).toEqual(['label']);

    write(join(root, 'shared/types.ts'), edited);

    expect(propNames(manager, card)).toEqual(['label', 'size']);
    expect(propNames(manager, button)).toEqual(['label', 'size']);
  });
});

describe('library props in the server docgen', () => {
  const docgenOf = (files: Record<string, string>, path: string) => {
    const root = project({ 'tsconfig.json': TSCONFIG, ...files });
    return new SvelteComponentMetaManager(typescript).generateDocgen(join(root, path), {
      server: true,
    });
  };
  // From `node_modules` on, as the path up to there differs per machine.
  const hiddenTypes = (docgen: Docgen) =>
    docgen.hiddenProps?.map((hidden) => ({
      ...hidden,
      fileName: hidden.fileName.slice(hidden.fileName.lastIndexOf('node_modules/')),
    }));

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
    expect(hiddenTypes(docgen)?.map(({ types }) => types)).toEqual([
      ['DOMAttributes', 'HTMLAttributes', 'AriaAttributes'],
    ]);
  });

  const LIBRARY = `export interface ModalProps {\n${Array.from({ length: 41 }, (_, index) => `  prop${index}?: string;`).join('\n')}\n}\n`;

  it('names the library type that declares the hidden props, with its file and their count', () => {
    const docgen = docgenOf(
      {
        'node_modules/fancy-ui/index.d.ts': LIBRARY,
        'src/Modal.svelte': `<script lang="ts">\n  import type { ModalProps } from 'fancy-ui';\n  interface Props extends ModalProps { trackingId?: string }\n  let { ...rest }: Props = $props();\n</script>\n`,
      },
      'src/Modal.svelte'
    );

    expect(docgen.props.map((prop) => prop.name)).toEqual(['trackingId']);
    expect(hiddenTypes(docgen)).toEqual([
      { fileName: 'node_modules/fancy-ui/index.d.ts', types: ['ModalProps'], count: 41 },
    ]);
  });

  it('lists every prop of a library type that is the props type itself', () => {
    const docgen = docgenOf(
      {
        'node_modules/fancy-ui/index.d.ts': LIBRARY,
        'src/Modal.svelte': `<script lang="ts">\n  import type { ModalProps } from 'fancy-ui';\n  let { ...rest }: ModalProps = $props();\n</script>\n`,
      },
      'src/Modal.svelte'
    );

    expect(docgen.props).toHaveLength(41);
    expect(docgen.hiddenProps).toBeUndefined();
  });

  it('keeps the native props a generic props interface selects with a Pick', () => {
    const docgen = docgenOf(
      {
        'src/Select.svelte': `<script lang="ts" generics="T">\n  import type { HTMLAttributes, HTMLButtonAttributes } from 'svelte/elements';\n  interface Props<T> extends Pick<HTMLButtonAttributes, 'disabled'>, HTMLAttributes<HTMLDivElement> { value: T }\n  let { ...rest }: Props<T> = $props();\n</script>\n`,
      },
      'src/Select.svelte'
    );

    expect(docgen.props.map((prop) => prop.name).toSorted()).toEqual(['disabled', 'value']);
  });

  it('reads the type params of a Svelte 4 `$$Generic`', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/List.svelte': `<script lang="ts">\n  type T = $$Generic<string>;\n  export let items: T[] = [];\n</script>\n`,
    });
    const path = join(root, 'src/List.svelte');
    const docgen = new SvelteComponentMetaManager(typescript).generateDocgen(path, {
      server: true,
    });

    expect(docgen.typeParams).toBe('T extends string');
  });
});

describe('SvelteComponentMetaManager program rooted on the stories', () => {
  const labelType = (
    files: Record<string, string>,
    docgenTsconfig?: string,
    path = 'Button',
    previewFile?: string
  ) => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      [`src/${path}.stories.ts`]: `import C from './${path}.svelte';\nexport default { component: C };\n`,
      ...files,
    });
    const manager = new SvelteComponentMetaManager(typescript, {
      tsconfig: docgenTsconfig === 'path' ? join(root, 'tsconfig.json') : undefined,
      programRoots: docgenTsconfig === 'full' ? 'full' : undefined,
      previewFile: previewFile && join(root, previewFile),
    });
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

  // The request-time check also compares the files the story and the preview import with the disk.
  it.each([
    ['the preview', '.storybook/preview.ts', "import '../src/theme';\nexport default {};\n"],
    [
      'the story',
      'src/Button.stories.ts',
      "import './theme';\nimport C from './Button.svelte';\nexport default { component: C };\n",
    ],
  ])('sees an edit not yet reported to a global type that only %s reaches', (_, importer, text) => {
    const theme = (type: string) =>
      `export {};\ndeclare global { interface Props { label: ${type} } }\n`;
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Button.svelte': component('Props'),
      'src/Button.stories.ts': `import C from './Button.svelte';\nexport default { component: C };\n`,
      'src/theme.ts': theme('string'),
      [importer]: text,
    });
    const manager = new SvelteComponentMetaManager(typescript, {
      previewFile: importer.startsWith('.storybook') ? join(root, importer) : undefined,
    });
    const labelType = () =>
      manager
        .generateDocgen(
          join(root, 'src/Button.svelte'),
          { server: true },
          join(root, 'src/Button.stories.ts')
        )
        .props.find((prop) => prop.name === 'label')?.type?.type;
    expect(labelType()).toBe('string');

    write(join(root, 'src/theme.ts'), theme('number'));

    expect(labelType()).toBe('number');
  });

  // A story that imports a linked package or a symlinked folder gets the component at its real path.
  it('reads a component that no tsconfig includes with the tsconfig of its story', () => {
    const root = project({
      'app/tsconfig.json': TSCONFIG,
      'app/src/Button.stories.ts': `import C from '../../linked/Button.svelte';\nexport default { component: C };\n`,
      'linked/Button.svelte': component('{ label: string }'),
    });
    link(join(root, 'app'), 'svelte');
    link(join(root, 'app'), '@sveltejs/ts-content-mapper');
    const manager = new SvelteComponentMetaManager(typescript);

    const docgen = manager.generateDocgen(
      join(root, 'linked/Button.svelte'),
      { server: true },
      join(root, 'app/src/Button.stories.ts')
    );

    expect(docgen.props.map((prop) => prop.name)).toEqual(['label']);
  });

  it('reads a component that no tsconfig includes with the tsconfig of each story that asks', () => {
    const app = (label: string) => ({
      tsconfig: JSON.stringify({
        compilerOptions: { strict: true, paths: { $theme: ['./src/theme.ts'] } },
        include: ['src'],
      }),
      theme: `export type Label = ${label};\n`,
      story: `import C from '../../linked/Button.svelte';\nexport default { component: C };\n`,
    });
    const a = app('string');
    const b = app('number');
    const root = project({
      'a/tsconfig.json': a.tsconfig,
      'a/src/theme.ts': a.theme,
      'a/src/Button.stories.ts': a.story,
      'b/tsconfig.json': b.tsconfig,
      'b/src/theme.ts': b.theme,
      'b/src/Button.stories.ts': b.story,
      'linked/Button.svelte': `<script lang="ts">\n  import type { Label } from '$theme';\n  let { label }: { label: Label } = $props();\n</script>\n`,
    });
    for (const dir of ['a', 'b']) {
      link(join(root, dir), 'svelte');
      link(join(root, dir), '@sveltejs/ts-content-mapper');
    }
    const manager = new SvelteComponentMetaManager(typescript);
    const labelType = (app: string) =>
      manager
        .generateDocgen(
          join(root, 'linked/Button.svelte'),
          { server: true },
          join(root, app, 'src/Button.stories.ts')
        )
        .props.find((prop) => prop.name === 'label')?.type?.type;

    expect(labelType('a')).toBe('string');
    expect(labelType('b')).toBe('number');
  });

  it.runIf(DOCGEN_TS_API === 'native')(
    'reads a component of a tsconfig that lists more than a megabyte of file names',
    () => {
      const root = project({
        'tsconfig.json': TSCONFIG,
        'src/Button.svelte': component('{ label: string }'),
      });
      mkdirSync(join(root, 'src/many'));
      for (let index = 0; index < 4500; index++) {
        writeFileSync(join(root, 'src/many', `${String(index).padStart(230, 'x')}.svelte`), '');
      }

      expect(
        propNames(new SvelteComponentMetaManager(typescript), join(root, 'src/Button.svelte'))
      ).toEqual(['label']);
    }
  );

  it('leaves the components that no story reaches out of the program', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Button.svelte': component('{ label: string }'),
      'src/Button.stories.ts': `import C from './Button.svelte';\nexport default { component: C };\n`,
      'src/Unused.svelte': component('{ other: string }'),
    });
    const manager = new SvelteComponentMetaManager(typescript);
    const button = join(root, 'src/Button.svelte');
    const unused = join(root, 'src/Unused.svelte');
    manager.generateDocgen(button, { server: true }, join(root, 'src/Button.stories.ts'));

    const configured = manager.getProjectForFile(button);
    expect(configured.hasSourceFile(button)).toBe(true);
    expect(configured.hasSourceFile(unused)).toBe(false);
  });

  it('keeps a global type from a .d.ts file nothing imports', () => {
    expect(
      labelType({
        'src/app.d.ts': 'interface AppProps { label: string }\n',
        'src/Button.svelte': component('AppProps'),
      })
    ).toBe('string');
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

  it('still documents a component after the only story that imported it stops importing it', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Button.svelte': component('{ label: string }'),
      'src/Card.svelte': component('{ title: string }'),
      'src/Button.stories.ts': `import Button from './Button.svelte';\nexport default { component: Button };\n`,
    });
    const manager = new SvelteComponentMetaManager(typescript);
    const button = join(root, 'src/Button.svelte');
    const story = join(root, 'src/Button.stories.ts');
    expect(propNames(manager, button)).toEqual(['label']);

    write(story, `export default { title: 'Button' };\n`);
    manager.onFilesChanged([{ filePath: story, type: 'changed' }]);

    expect(propNames(manager, join(root, 'src/Card.svelte'))).toEqual(['title']);
    expect(manager.getProjectForFile(button).hasSourceFile(button)).toBe(false);
    expect(propNames(manager, button)).toEqual(['label']);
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

  it('keeps package.json#exports .svelte imports cacheable while still marking missing local .svelte imports uncacheable', async () => {
    const root = project({
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          strict: true,
          module: 'esnext',
          moduleResolution: 'bundler',
          allowArbitraryExtensions: true,
        },
        include: ['src/**/*'],
      }),
      'node_modules/@acme/kit/package.json': JSON.stringify({
        name: '@acme/kit',
        exports: {
          './Icon.svelte': './static/Icon.svelte',
        },
      }),
      'node_modules/@acme/kit/static/Icon.svelte': '<svg />\n',
      'src/empty-side-effect.ts': '',
      'src/Button.svelte': `<script lang="ts">\n  import './empty-side-effect';\n  import Icon from '@acme/kit/Icon.svelte';\n  let { label }: { label: string } = $props();\n  void Icon;\n</script>\n`,
      'src/Broken.svelte': `<script lang="ts">\n  import Missing from './Missing.svelte';\n  let { label }: { label: string } = $props();\n  void Missing;\n</script>\n`,
    });
    const manager = new SvelteComponentMetaManager(typescript);
    const buttonInput = { id: 'button' };
    const brokenInput = { id: 'broken' };

    const { trace } = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(buttonInput, async () =>
        manager.generateDocgen(join(root, 'src/Button.svelte'), { server: true })
      );
      await traceDocgenInput(brokenInput, async () =>
        manager.generateDocgen(join(root, 'src/Broken.svelte'), { server: true })
      );
    });

    expect(trace.inputs.get(buttonInput)?.uncacheable).toBe(false);
    const tracedFiles = [...trace.projects.values()].flatMap((p) => [...p.files.keys()]);
    expect(tracedFiles.some((file) => file.endsWith('/src/empty-side-effect.ts'))).toBe(true);
    expect(trace.inputs.get(brokenInput)?.uncacheable).toBe(true);
  });

  it('reads an imported component created after the first request without a file watcher', () => {
    const root = project({
      'tsconfig.json': TSCONFIG,
      'src/Wrapper.svelte': `<script lang="ts">\n  import type { ComponentProps } from 'svelte';\n  import Inner from './Inner.svelte';\n  let { ...rest }: ComponentProps<typeof Inner> = $props();\n</script>\n`,
    });
    const manager = new SvelteComponentMetaManager(typescript);
    const wrapper = join(root, 'src/Wrapper.svelte');
    expect(propNames(manager, wrapper)).toEqual([]);

    write(join(root, 'src/Inner.svelte'), component('{ label: string }'));

    expect(propNames(manager, wrapper)).toEqual(['label']);
  });
});
