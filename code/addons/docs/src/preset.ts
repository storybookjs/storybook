import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { StoryIndexGenerator } from 'storybook/internal/core-server';
import type { EnrichCsfOptions } from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';
import type { Options, PresetProperty, StorybookConfigRaw } from 'storybook/internal/types';

import { resolvePackageDir } from '../../../core/src/shared/utils/module';
import type { CompileOptions } from './compiler';
import { registerMdxService } from './mdx-service/server.ts';

type DocsOptions = Options & {
  csfPluginOptions?: EnrichCsfOptions | null;
  mdxPluginOptions?: CompileOptions;
};

/**
 * Get the resolvedReact preset, which points either to the user's react dependencies or the react
 * dependencies shipped with addon-docs if the user has not installed react explicitly.
 */
const getResolvedReact = async (options: Options) => {
  const resolvedReact = (await options.presets.apply('resolvedReact', {})) as any;
  // resolvedReact should always be set by the time we get here, but just in case, we'll default to addon-docs's react dependencies
  return {
    react: resolvedReact.react ?? resolvePackageDir('react'),
    reactDom: resolvedReact.reactDom ?? resolvePackageDir('react-dom'),
    // In Webpack, symlinked MDX files will cause @mdx-js/react to not be resolvable if it is not hoisted
    // This happens for the SB monorepo's template stories when a sandbox has a different react version than
    // addon-docs, causing addon-docs's dependencies not to be hoisted.
    // This might also affect regular users who have a similar setup.
    // Explicitly alias @mdx-js/react to avoid this issue.
    mdx: resolvedReact.mdx ?? fileURLToPath(import.meta.resolve('@mdx-js/react')),
  };
};

async function webpack(webpackConfig: any = {}, options: DocsOptions) {
  const { module = {} } = webpackConfig;

  const { csfPluginOptions = {}, mdxPluginOptions = {} } = options;

  const enrichCsf = await options.presets.apply('experimental_enrichCsf');
  const { webpack: csfPluginWebpack } = await import('./csf-plugin/index.ts');

  const rehypeSlug = (await import('rehype-slug')).default;
  const rehypeExternalLinks = (await import('rehype-external-links')).default;

  const mdxLoaderOptions: CompileOptions = await options.presets.apply('mdxLoaderOptions', {
    ...mdxPluginOptions,
    mdxCompileOptions: {
      providerImportSource: fileURLToPath(
        import.meta.resolve('@storybook/addon-docs/mdx-react-shim')
      ),
      ...mdxPluginOptions.mdxCompileOptions,
      rehypePlugins: [
        ...(mdxPluginOptions?.mdxCompileOptions?.rehypePlugins ?? []),
        rehypeSlug,
        rehypeExternalLinks,
      ],
    },
  });

  logger.info(`Addon-docs: using MDX3`);

  // Use the resolvedReact preset to alias react and react-dom to either the users version or the version shipped with addon-docs
  const { react, reactDom, mdx } = await getResolvedReact(options);

  let alias;

  /**
   * Add aliases for `@storybook/addon-docs` & `@storybook/blocks` These must be singletons to avoid
   * multiple instances of react & emotion being loaded, both would cause the components to fail to
   * render.
   */
  if (Array.isArray(webpackConfig.resolve?.alias)) {
    alias = [...webpackConfig.resolve?.alias];
    alias.push(
      {
        name: 'react',
        alias: react,
      },
      {
        name: 'react-dom',
        alias: reactDom,
      },
      {
        name: '@mdx-js/react',
        alias: mdx,
      }
    );
  } else {
    alias = {
      ...webpackConfig.resolve?.alias,
      react,
      'react-dom': reactDom,
      '@mdx-js/react': mdx,
    };
  }

  const result = {
    ...webpackConfig,
    plugins: [
      ...(webpackConfig.plugins || []),

      ...(csfPluginOptions
        ? [
            csfPluginWebpack({
              ...csfPluginOptions,
              enrichCsf,
            }),
          ]
        : []),
    ],
    resolve: {
      ...webpackConfig.resolve,
      alias,
    },
    module: {
      ...module,
      rules: [
        ...(module.rules || []),
        {
          test: /\.mdx?$/i,
          exclude: /(stories|story)\.mdx$/,
          use: [
            {
              loader: fileURLToPath(import.meta.resolve('@storybook/addon-docs/mdx-loader')),
              options: mdxLoaderOptions,
            },
          ],
        },
      ],
    },
  };

  return result;
}

const docs: PresetProperty<'docs'> = (input = {}, options) => {
  if (options?.build?.test?.disableAutoDocs) {
    return undefined;
  }

  const result: StorybookConfigRaw['docs'] = {
    ...input,
    defaultName: 'Docs',
  };

  const docsMode = options.docs;
  if (docsMode) {
    result.docsMode = docsMode;
  }
  return result;
};

export const viteFinal = async (config: any, options: DocsOptions) => {
  const { plugins = [] } = config;
  const { csfPluginOptions = {} } = options;

  const { mdxPlugin } = await import('./mdx-plugin');
  const { vite: csfPluginVite } = await import('./csf-plugin/index.ts');
  const enrichCsf = await options.presets.apply('experimental_enrichCsf');

  // Use the resolvedReact preset to alias react and react-dom to either the users version or the version shipped with addon-docs
  const { react, reactDom, mdx } = await getResolvedReact(options);

  const packageDeduplicationPlugin = {
    name: 'storybook:package-deduplication',
    enforce: 'pre',
    config: () => ({
      resolve: {
        alias: {
          react,
          // Vite doesn't respect export maps when resolving an absolute path, so we need to do that manually here
          ...(isAbsolute(reactDom) && { 'react-dom/server': `${reactDom}/server.browser.js` }),
          'react-dom': reactDom,
          '@mdx-js/react': mdx,
        },
      },
    }),
  };

  if (csfPluginOptions) {
    plugins.unshift(
      csfPluginVite({
        ...csfPluginOptions,
        enrichCsf,
      })
    );
  }

  // add alias plugin early to ensure any other plugins that also add the aliases will override this
  // eg. the preact vite plugin adds its own aliases
  plugins.unshift(packageDeduplicationPlugin);
  // mdx plugin needs to be before any react plugins
  plugins.unshift(mdxPlugin(options));

  return {
    ...config,
    plugins,
  };
};

/*
 * This is a workaround for https://github.com/Swatinem/rollup-plugin-dts/issues/162
 * something down the dependency chain is using typescript namespaces, which are not supported by rollup-plugin-dts
 */
const webpackX = webpack as any;
const docsX = docs as any;

/**
 * If the user has not installed react explicitly in their project, the resolvedReact preset will
 * not be set. We then set it here in addon-docs to use addon-docs's react version that always
 * exists. This is just a fallback that never overrides the existing preset, but ensures that there
 * is always a resolved react.
 */
export const resolvedReact = async (existing: any) => ({
  react: existing?.react ?? resolvePackageDir('react'),
  reactDom: existing?.reactDom ?? resolvePackageDir('react-dom'),
  mdx: existing?.mdx ?? fileURLToPath(import.meta.resolve('@mdx-js/react')),
});

export const services = async (_value: void, options: Options): Promise<void> => {
  const features = await options.presets.apply('features');

  if (features?.docgenServer && features?.componentsManifest) {
    registerMdxService({
      getIndex: () =>
        options.presets
          .apply<StoryIndexGenerator>('storyIndexGenerator')
          .then((generator) => generator.getIndex()),
    });
  }
};

// The React entries are only pre-bundled when React is the resolved implementation. When
// resolvedReact points at preact/compat (the Preact renderer), a project without React installed
// cannot resolve them in Vite's dependency optimizer, so every run warns about them (#36686);
// addon-docs' own entries resolve through its dependencies and stay.
const optimizeViteDeps = async (input: string[] = [], options: Options): Promise<string[]> => {
  const resolvedReact = (await options.presets.apply('resolvedReact', {})) as {
    react?: string;
    reactDom?: string;
  };
  const usesPreactCompat =
    resolvedReact.react === 'preact/compat' || resolvedReact.reactDom === 'preact/compat';
  return [
    ...input,
    '@storybook/addon-docs',
    '@storybook/addon-docs/blocks',
    '@storybook/addon-docs > @mdx-js/react',
    ...(usesPreactCompat ? [] : ['react-dom/client', 'react/jsx-runtime', 'react']),
  ];
};

export { webpackX as webpack, docsX as docs, optimizeViteDeps };
export { manifests as experimental_manifests } from './manifest';
