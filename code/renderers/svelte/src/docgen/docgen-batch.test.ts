// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, expect, it } from 'vitest';

import type { DocgenPayload, IndexEntry } from 'storybook/internal/types';

import { createDocgenProvider } from './docgen-worker.ts';

// These tests use a real directory: the provider compiles the components with svelte2tsx and builds
// a TypeScript program of them, which read the disk.
const story = (name: string) =>
  `import ${name} from './${name}.svelte';\nexport default { component: ${name} };\nexport const Primary = {};\n`;
const component = (prop: string) =>
  `<script lang="ts">\n  let { ${prop} }: { ${prop}: string } = $props();\n</script>\n\n<button>{${prop}}</button>\n`;

let root: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'svelte-docgen-batch-'));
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
  'documents the components that arrive together as it documents each alone',
  { timeout: 120_000 },
  async () => {
    const names = ['Button', 'Card', 'Icon'];
    const provider = createDocgenProvider()(async () => undefined);

    const together = await Promise.all(names.map((name) => provider({ entry: entry(name) })));
    const alone: (DocgenPayload | undefined)[] = [];
    for (const name of names) {
      alone.push(await createDocgenProvider()(async () => undefined)({ entry: entry(name) }));
    }

    expect(together.map(propsOrError)).toEqual([['label'], ['title'], ['name']]);
    expect(together).toEqual(alone);
  }
);

it(
  'documents the other components of a batch when one of them does not compile',
  { timeout: 120_000 },
  async () => {
    const provider = createDocgenProvider()(async () => undefined);

    const payloads = await Promise.all(
      ['Button', 'Card', 'Icon', 'Broken'].map((name) => provider({ entry: entry(name) }))
    );

    expect(payloads.map(propsOrError)).toEqual([['label'], ['title'], ['name'], 'error']);
  }
);
