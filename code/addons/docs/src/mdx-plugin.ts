import { fileURLToPath } from 'node:url';

import type { Options } from 'storybook/internal/types';

import { createFilter } from '@rollup/pluginutils';
import type { Plugin } from 'vite';

import type { CompileOptions } from './compiler/index.ts';
import { compile } from './compiler/index.ts';

export async function mdxPlugin(options: Options): Promise<Plugin> {
  const include = /\.mdx?$/i;
  const filter = createFilter(include);
  const { presets } = options;
  const presetOptions = await presets.apply<Record<string, any>>('options', {});
  const mdxPluginOptions = presetOptions?.mdxPluginOptions as CompileOptions;

  const rehypeSlug = (await import('rehype-slug')).default;
  const rehypeExternalLinks = (await import('rehype-external-links')).default;

  return {
    name: 'storybook:mdx-plugin',
    enforce: 'pre',
    transform: {
      filter: { id: include },
      async handler(src, id) {
        if (!filter(id)) {
          return undefined;
        }

        const mdxLoaderOptions: CompileOptions = await presets.apply('mdxLoaderOptions', {
          ...mdxPluginOptions,
          mdxCompileOptions: {
            providerImportSource: fileURLToPath(
              import.meta.resolve('@storybook/addon-docs/mdx-react-shim')
            ),
            ...mdxPluginOptions?.mdxCompileOptions,
            rehypePlugins: [
              ...(mdxPluginOptions?.mdxCompileOptions?.rehypePlugins ?? []),
              rehypeSlug,
              rehypeExternalLinks,
            ],
          },
        });

        const code = String(await compile(src, { ...mdxLoaderOptions, filepath: id }));

        return {
          code,
          // TODO: support source maps
          map: null,
        };
      },
    },
  };
}
