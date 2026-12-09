import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { normalizeStories } from 'storybook/internal/common';
import type { Options } from 'storybook/internal/types';

import { fs, vol } from 'memfs';
import type { Rollup } from 'vite';

import { moduleScopePlugin } from './module-scope-plugin.ts';

vi.mock('node:fs/promises', { spy: true });

const source = `import { Button, type ButtonProps } from './Button';\nexport const Primary: ButtonProps = { component: Button };`;
const code = `import { jsx } from 'react/jsx-runtime';\nimport { Button } from './Button';\nexport const Primary = { component: Button };`;

const transform = async (file: string, mode: 'dev' | 'build' = 'build') => {
  const workingDir = process.cwd();
  const specifiers = normalizeStories(['../src/**/*.story.tsx', '../src/**/*.mdx'], {
    configDir: resolve('.storybook'),
    workingDir,
  });
  const plugin = moduleScopePlugin({
    presets: { apply: async () => ({ specifiers, options: { workingDir } }) },
  } as unknown as Options);
  const id = resolve(file);
  vol.fromNestedJSON({ [id]: source });
  const context = { environment: { mode } } as unknown as Rollup.TransformPluginContext;
  return plugin.transform.filter.id.test(id)
    ? plugin.transform.handler.call(context, code, id)
    : undefined;
};

describe('moduleScopePlugin', () => {
  beforeEach(() => {
    vol.reset();
    vi.mocked(readFile).mockImplementation(fs.promises.readFile as unknown as typeof readFile);
  });

  it('adds the names its author wrote to a file the stories field of the main config takes in', async () => {
    const result = await transform('src/Button.story.tsx');

    expect(result?.code).toBe(
      `${code}\n(globalThis.__STORYBOOK_MODULE_SCOPES__ ||= {})["./src/Button.story.tsx"] = () => ({ Button, Primary });`
    );
    expect(result?.map).toBeNull();
  });

  it('returns a source map in dev, where it can be the only one a story gets', async () => {
    const result = await transform('src/Button.story.tsx', 'dev');

    expect(JSON.parse(result?.map as string)).toMatchObject({
      sources: [resolve('src/Button.story.tsx')],
    });
  });

  it.each([
    ['a file that is not a story file', 'src/Button.tsx'],
    ['a docs page', 'src/Button.mdx'],
  ])('leaves %s as it is', async (_, file) => {
    expect(await transform(file)).toBeUndefined();
  });
});
