import { createServer as createHttpServer } from 'node:http';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import type { Options, Presets } from 'storybook/internal/types';
import type { InlineConfig } from 'vite';

import { createViteServer } from './vite-server.ts';

const { createServerMock, capturedConfigs } = vi.hoisted(() => {
  const capturedConfigs: InlineConfig[] = [];
  const createServerMock = vi.fn(async (config: InlineConfig) => {
    capturedConfigs.push(config);
    return { name: 'mock-vite-server' };
  });
  return { createServerMock, capturedConfigs };
});

vi.mock('vite', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vite')>()),
  createServer: createServerMock,
}));

vi.mock('./vite-config.ts', () => ({
  commonConfig: vi.fn(async () => ({})),
}));

vi.mock('./logger.ts', () => ({
  createViteLogger: vi.fn(async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })),
}));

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
    createServerMock.mockClear();
    capturedConfigs.length = 0;
  });

  it('does not set hmr.port so the HMR client uses the page port (#37965)', async () => {
    // Behind a reverse proxy the page and the dev server are on different
    // ports. A pinned hmr.port is baked into the HMR client, so the browser
    // tries the dev server port on the proxy host and HMR fails. Without a
    // port Vite leaves hmrPort null and the client uses the page port.
    const devServer = createHttpServer();
    await createViteServer(makeOptions({ port: 6006 }), devServer);

    expect(createServerMock).toHaveBeenCalledTimes(1);
    const config = capturedConfigs[0]!;
    const hmr = config.server?.hmr as { port?: number; server?: unknown } | undefined;
    expect(hmr).toBeDefined();
    expect(hmr?.port).toBeUndefined();
    expect(hmr?.server).toBe(devServer);
    devServer.close();
  });

  it('keeps hmr.server as the dev server when no port is given (#37965)', async () => {
    const devServer = createHttpServer();
    await createViteServer(makeOptions({ port: undefined }), devServer);

    expect(createServerMock).toHaveBeenCalledTimes(1);
    const config = capturedConfigs[0]!;
    const hmr = config.server?.hmr as { port?: number; server?: unknown } | undefined;
    expect(hmr).toBeDefined();
    expect(hmr?.port).toBeUndefined();
    expect(hmr?.server).toBe(devServer);
    devServer.close();
  });
});
