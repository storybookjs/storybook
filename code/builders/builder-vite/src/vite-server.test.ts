import { createServer as createHttpServer } from 'node:http';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import type { Options, Presets } from 'storybook/internal/types';
import { createServer } from 'vite';
import type { InlineConfig, ViteDevServer } from 'vite';

import { createViteServer } from './vite-server.ts';
import { commonConfig } from './vite-config.ts';
import { createViteLogger } from './logger.ts';

vi.mock('vite', { spy: true });
vi.mock('./vite-config.ts', () => ({
  commonConfig: vi.fn(),
}));
vi.mock('./logger.ts', () => ({
  createViteLogger: vi.fn(),
}));

const createServerMock = vi.mocked(createServer);
const commonConfigMock = vi.mocked(commonConfig);
const createViteLoggerMock = vi.mocked(createViteLogger);

const makeOptions = (overrides: Partial<Options> = {}): Options =>
  ({
    configType: 'DEVELOPMENT',
    configDir: '',
    packageJson: {},
    channel: new Channel({}),
    port: 6006,
    presets: {
      apply: async (key: string, config?: unknown) => {
        if (key === 'viteFinal') {
          return config;
        }
        return {};
      },
    } as Presets,
    presetsList: [],
    ...overrides,
  }) as Options;

describe('createViteServer', () => {
  beforeEach(() => {
    commonConfigMock.mockResolvedValue({});
    createViteLoggerMock.mockResolvedValue({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    } as unknown as Awaited<ReturnType<typeof createViteLogger>>);
    createServerMock.mockImplementation(
      async () => ({ name: 'mock-vite-server' }) as unknown as ViteDevServer
    );
  });

  it('does not set a WebSocket port so the HMR client uses the page port (#37965)', async () => {
    const devServer = createHttpServer();
    await createViteServer(makeOptions({ port: 6006 }), devServer);

    expect(createServerMock).toHaveBeenCalledTimes(1);
    const config = createServerMock.mock.lastCall?.[0] as InlineConfig;
    const serverOptions = config.server as
      | { ws?: { port?: number; server?: unknown }; hmr?: { port?: number; server?: unknown } }
      | undefined;
    const wsOptions = serverOptions?.ws ?? serverOptions?.hmr;
    expect(wsOptions).toBeDefined();
    expect(wsOptions?.port).toBeUndefined();
    expect(wsOptions?.server).toBe(devServer);
    devServer.close();
  });
});
