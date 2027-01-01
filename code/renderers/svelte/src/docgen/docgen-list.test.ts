// @vitest-environment node
import { forEachInput, forOneInput } from 'storybook/internal/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { afterAll, beforeAll, expect, it } from 'vitest';

import type { DocgenPayload, IndexEntry } from 'storybook/internal/types';

import { createDocgenProvider } from './docgen-worker.ts';

// This test uses a real directory: the provider compiles the components with svelte2tsx and builds
// a TypeScript program of them, which read the disk.
const story = (name: string) =>
  `import ${name} from './${name}.svelte';\nexport default { component: ${name} };\nexport const Primary = {};\n`;
const component = (prop: string) =>
  `<script lang="ts">\n  let { ${prop} }: { ${prop}: string } = $props();\n</script>\n\n<button>{${prop}}</button>\n`;

let root: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'svelte-docgen-list-'));
  const files: Record<string, string> = {
    'Button.svelte': component('label'),
    'Card.svelte': component('title'),
    'Icon.svelte': component('name'),
    // A block left open, which svelte2tsx cannot compile.
    'Broken.svelte': `{#if open}\n  <p>Open</p>\n`,
  };
  for (const [file, source] of Object.entries(files)) {
    writeFileSync(join(root, file), source);
    writeFileSync(join(root, file.replace('.svelte', '.stories.ts')), story(file.split('.')[0]));
  }
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

const entry = (name: string): IndexEntry => ({
  type: 'story',
  subtype: 'story',
  id: `${name.toLowerCase()}--primary`,
  name: 'Primary',
  title: name,
  importPath: join(root, `${name}.stories.ts`),
});

// The props of a payload, or that it has an error.
const propsOrError = (payload: DocgenPayload | undefined) =>
  payload?.error ? 'error' : Object.keys(payload?.argTypes ?? {});

it(
  'documents the components of one call as it documents each alone, also when one does not compile',
  { timeout: 120_000 },
  async () => {
    const names = ['Button', 'Card', 'Icon', 'Broken'];
    const nothingBelow = forEachInput(async () => undefined);

    const together = (
      await createDocgenProvider()(nothingBelow)(names.map((name) => ({ entry: entry(name) })))
    ).map((result) => (result.status === 'fulfilled' ? result.value : result.reason));
    const alone: (DocgenPayload | undefined)[] = [];
    for (const name of names) {
      alone.push(await forOneInput(createDocgenProvider()(nothingBelow))({ entry: entry(name) }));
    }

    expect(together.map(propsOrError)).toEqual([['label'], ['title'], ['name'], 'error']);
    expect(together).toEqual(alone);
  }
);

it(
  'reports the files on disk that the components of a call were read from',
  { timeout: 120_000 },
  async () => {
    writeFileSync(join(root, 'size.ts'), `export type Size = 'small' | 'large';`);
    writeFileSync(
      join(root, 'Chip.svelte'),
      `<script lang="ts">\n  import type { Size } from './size';\n  import Icon from './Icon.svelte';\n  let { size }: { size: Size } = $props();\n</script>\n\n<Icon name={size} />\n`
    );
    writeFileSync(join(root, 'Chip.stories.ts'), story('Chip'));
    const provider = createDocgenProvider()(async (inputs) =>
      inputs.map(() => ({ status: 'fulfilled', value: undefined, dependencies: { files: [] } }))
    );

    const [{ dependencies }] = await provider([{ entry: entry('Chip') }]);

    expect(dependencies?.files.map((file) => relative(root, file)).sort()).toEqual([
      '',
      'Chip.stories.ts',
      'Chip.svelte',
      'Icon.svelte',
      'size.ts',
    ]);
  }
);
