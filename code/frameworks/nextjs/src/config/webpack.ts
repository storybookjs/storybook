import { fileURLToPath } from 'node:url';

import type { NextConfig } from 'next';
import type { Configuration as WebpackConfig } from 'webpack';
import type webpack from 'webpack';

import { addScopedAlias, isNextVersionGte, resolveNextConfig } from '../utils.ts';

const isNext16orNewer = isNextVersionGte('16.0.0');

const tryResolve = (path: string) => {
  try {
    return fileURLToPath(import.meta.resolve(path)) || false;
  } catch (err) {
    return false;
  }
};

export const configureConfig = async ({
  baseConfig,
  nextConfigPath,
  webpackInstance,
}: {
  baseConfig: WebpackConfig;
  nextConfigPath?: string;
  webpackInstance: typeof webpack;
}): Promise<NextConfig> => {
  const nextConfig = await resolveNextConfig({ nextConfigPath });

  // TODO: Remove this once we only support Next.js 16 and above
  if (!isNext16orNewer) {
    addScopedAlias(baseConfig, 'next/config');
  }

  // @ts-expect-error We know that alias is an object
  if (baseConfig.resolve?.alias?.['react-dom']) {
    // Removing the alias to react-dom to avoid conflicts with the alias we are setting
    // because the react-dom alias is an exact match and we need to alias separate parts of react-dom
    // in different places
    // @ts-expect-error We know that alias is an object
    delete baseConfig.resolve.alias?.['react-dom'];
  }

  if (tryResolve('next/dist/compiled/react')) {
    addScopedAlias(baseConfig, 'react', 'next/dist/compiled/react');
  }
  if (tryResolve('next/dist/compiled/react-dom/cjs/react-dom-test-utils.production.js')) {
    addScopedAlias(
      baseConfig,
      'react-dom/test-utils',
      'next/dist/compiled/react-dom/cjs/react-dom-test-utils.production.js'
    );
  }
  if (tryResolve('next/dist/compiled/react-dom')) {
    addScopedAlias(baseConfig, 'react-dom$', 'next/dist/compiled/react-dom');
    addScopedAlias(baseConfig, 'react-dom/client', 'next/dist/compiled/react-dom/client');
    addScopedAlias(baseConfig, 'react-dom/server', 'next/dist/compiled/react-dom/server');
  }

  setupRuntimeConfig(baseConfig, nextConfig, webpackInstance);

  return nextConfig;
};

const setupRuntimeConfig = (
  baseConfig: WebpackConfig,
  nextConfig: NextConfig,
  webpackInstance: typeof webpack
): void => {
  const definePluginConfig: Record<string, any> = {};

  // TODO: Remove this once we only support Next.js 16 and above
  if (!isNext16orNewer) {
    // Next.js < 16 has `publicRuntimeConfig`; later versions removed it.
    const legacyNextConfig: NextConfig & { publicRuntimeConfig?: unknown } = nextConfig;

    // this mimics what nextjs does client side
    // https://github.com/vercel/next.js/blob/57702cb2a9a9dba4b552e0007c16449cf36cfb44/packages/next/client/index.tsx#L101
    definePluginConfig['process.env.__NEXT_RUNTIME_CONFIG'] = JSON.stringify({
      serverRuntimeConfig: {},
      publicRuntimeConfig: legacyNextConfig.publicRuntimeConfig,
    });
  }

  const newNextLinkBehavior = (nextConfig.experimental as any)?.newNextLinkBehavior;

  definePluginConfig['process.env.__NEXT_NEW_LINK_BEHAVIOR'] = newNextLinkBehavior;

  // Consumed by the next/link mock to normalize hrefs the way the real <Link> does.
  definePluginConfig['process.env.__NEXT_TRAILING_SLASH'] = nextConfig.trailingSlash;
  definePluginConfig['process.env.__NEXT_MANUAL_TRAILING_SLASH'] =
    nextConfig.skipTrailingSlashRedirect;

  baseConfig.plugins?.push(new webpackInstance.DefinePlugin(definePluginConfig));
};
