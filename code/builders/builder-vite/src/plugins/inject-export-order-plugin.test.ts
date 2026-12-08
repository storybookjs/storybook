import type { Rollup } from 'vite';
import { describe, expect, it } from 'vitest';

import { injectExportOrderPlugin } from './inject-export-order-plugin.ts';

const transform = async (code: string, id: string, mode: 'dev' | 'build' = 'build') => {
  const plugin = await injectExportOrderPlugin();
  const context = {
    environment: { mode },
    error(error: Rollup.RollupError, pos?: number) {
      throw { ...error, pos };
    },
  } as unknown as Rollup.TransformPluginContext;
  return plugin.transform.handler.call(context, code, id);
};

describe('injectExportOrderPlugin', () => {
  it('appends the named exports in source order', async () => {
    const result = await transform(
      'export default { title: "Button" };\nexport const Primary = {};\nexport const Secondary = {};',
      '/src/Button.stories.js'
    );

    expect(result?.code).toContain(';export const __namedExportsOrder = ["Primary","Secondary"];');
  });

  it('leaves the module scope of a story file out of the order', async () => {
    const result = await transform(
      'export const Primary = {};\nexport const __moduleScope = () => ({ Primary });',
      '/src/Button.stories.js'
    );

    expect(result?.code).toContain(';export const __namedExportsOrder = ["Primary"];');
  });

  it('returns no source map in a build, since appending moves no code', async () => {
    const code = 'export default {};\nexport const Primary = {};';
    const result = await transform(code, '/src/Button.stories.js', 'build');

    expect(result?.code.startsWith(code)).toBe(true);
    expect(result?.map).toBeNull();
  });

  it('returns a source map in dev, where it can be the only one a story gets', async () => {
    const result = await transform('export const Primary = {};', '/src/Button.stories.js', 'dev');

    expect(JSON.parse(result?.map as string)).toMatchObject({
      sources: ['/src/Button.stories.js'],
    });
  });

  it('suggests a JSX extension when a .js story file cannot be parsed', async () => {
    await expect(
      transform(
        'export default { title: "Button" };\nexport const Primary = () => <button>Hi</button>;',
        '/src/Button.stories.js'
      )
    ).rejects.toMatchObject({
      message:
        'Failed to parse the story file. If you are using JSX, make sure to name the file with the .jsx or .tsx extension.',
      pos: 85,
    });
  });

  it('does not suggest a JSX extension for .jsx story files', async () => {
    await expect(
      transform('export const Primary = () => <button>Hi</button>;', '/src/Button.stories.jsx')
    ).rejects.toMatchObject({
      message: 'Failed to parse the story file.',
    });
  });
});
