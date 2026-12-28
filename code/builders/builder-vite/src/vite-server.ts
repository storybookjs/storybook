import type { Options } from 'storybook/internal/types';

import type { Server } from 'http';
import type { InlineConfig, ServerOptions } from 'vite';

import { createViteLogger } from './logger.ts';
import { devServerWsOptions } from './utils/vite-features.ts';
import { commonConfig } from './vite-config.ts';

export async function createViteServer(options: Options, devServer: Server) {
  const { presets } = options;

  const commonCfg = await commonConfig(options, 'development');

  const { allowedHosts } = await presets.apply('core', {});

  const config: InlineConfig & { server: ServerOptions } = {
    ...commonCfg,
    server: {
      allowedHosts,
      middlewareMode: true,
      ...devServerWsOptions({
        port: options.port,
        server: devServer,
      }),
      fs: {
        strict: true,
      },
    },
    appType: 'custom' as const,
  };

  // '0.0.0.0' binds to all interfaces, which is useful for Docker and other containerized environments
  if (
    options.host === '0.0.0.0' &&
    (!allowedHosts || (Array.isArray(allowedHosts) && allowedHosts.length === 0))
  ) {
    config.server.allowedHosts = true;
  } else if (options.host && options.host !== '0.0.0.0' && allowedHosts !== true) {
    // Storybook's own host check always lets the `--host` hostname through, so Vite's has to as
    // well, or the preview's module requests get a 403 from Vite
    config.server.allowedHosts = [...(allowedHosts ?? []), options.host];
  }

  const finalConfig = await presets.apply('viteFinal', config, options);

  if (
    options.features?.experimental_federation ||
    (options.previewOnly && process.env.SB_INTERNAL_FEDERATION_OVERRIDES)
  ) {
    const { localFederationPlugin } = await import('./federation/local.ts');
    const plugin = await localFederationPlugin(options);
    if (plugin) finalConfig.plugins = [plugin, ...(finalConfig.plugins ?? [])];
  }

  const { createServer } = await import('vite');

  finalConfig.customLogger ??= await createViteLogger();
  return createServer(finalConfig);
}
