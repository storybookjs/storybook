import type { Options } from 'storybook/internal/types';

import type { Server } from 'http';
import type { InlineConfig, ServerOptions } from 'vite';

import { createViteLogger } from './logger.ts';
import { devServerWsOptions } from './utils/vite-features.ts';
import { SB_VIRTUAL_FILES, getResolvedVirtualModuleId } from './virtual-file-names.ts';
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
  }

  const finalConfig = await presets.apply('viteFinal', config, options);

  const { createServer } = await import('vite');

  finalConfig.customLogger ??= await createViteLogger();
  const server = await createServer(finalConfig);

  // Once Storybook listens, because a warm-up that starts earlier delays the start. Vite transforms
  // the preview entry and its static imports, and logs a failure itself instead of rejecting.
  devServer.once('listening', () => {
    void server.environments.client.warmupRequest(
      getResolvedVirtualModuleId(SB_VIRTUAL_FILES.VIRTUAL_APP_FILE)
    );
  });

  return server;
}
