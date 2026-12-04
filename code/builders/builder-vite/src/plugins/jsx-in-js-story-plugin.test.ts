import type { Rollup } from 'vite';
import { parseAst } from 'vite';
import { describe, expect, it } from 'vitest';

import { jsxInJsStoryPlugin } from './jsx-in-js-story-plugin.ts';

const jsxStory =
  'export default { title: "Button" };\nexport const Primary = { render: () => <button>Hi</button> };';

const transform = async (
  code: string,
  id: string,
  resolvedConfig: Record<string, unknown> = { esbuild: { include: /\.(m?ts|[jt]sx)$/ } }
) => {
  const plugin = await jsxInJsStoryPlugin();
  (plugin.configResolved as (config: unknown) => void)(resolvedConfig);
  const context = {
    parse: parseAst,
    error(error: Rollup.RollupError, pos?: number) {
      throw { ...error, pos };
    },
  } as unknown as Rollup.TransformPluginContext;
  return plugin.transform.handler.call(context, code, id);
};

describe('jsxInJsStoryPlugin', () => {
  it('suggests a JSX extension when a .js story file contains JSX', async () => {
    await expect(transform(jsxStory, '/src/Button.stories.js')).rejects.toMatchObject({
      message:
        'Failed to parse the story file. If you are using JSX, make sure to name the file with the .jsx or .tsx extension.',
      pos: 75,
    });
  });

  it('leaves valid .js story files alone', async () => {
    const result = await transform(
      'export default { title: "Button" };\nexport const Primary = {};',
      '/src/Button.stories.js'
    );

    expect(result).toBeUndefined();
  });

  it('does not check files the project already transforms, such as .js files with a JSX loader', async () => {
    const result = await transform(jsxStory, '/src/Button.stories.js', {
      esbuild: { loader: 'jsx', include: /\.[jt]sx?$/ },
    });

    expect(result).toBeUndefined();
  });

  it('does not check files the oxc transform handles', async () => {
    const result = await transform(jsxStory, '/src/Button.stories.js', {
      oxc: { include: /\.[jt]sx?$/ },
    });

    expect(result).toBeUndefined();
  });

  it('does not check .jsx story files', async () => {
    const result = await transform(jsxStory, '/src/Button.stories.jsx');

    expect(result).toBeUndefined();
  });
});
