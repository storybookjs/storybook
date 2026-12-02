import { createServer as createHttpServer } from 'node:http';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import type { Options, Presets } from 'storybook/internal/types';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

import { devServerWsOptions } from '../utils/vite-features.ts';
import { createViteServer } from './vite-server.ts';
import { commonConfig } from './vite-config.ts';
import { createViteLogger } from './logger.ts';

vi.mock('vite', { spy: true });
vi.mock('./vite-config.ts', { spy: true });
vi.mock('./logger.ts', { spy: true });

const createServerMock = vi.mocked(createServer);
const commonConfigMock = vi.mocked(commonConfig);
const createViteLoggerMock = vi.mocked(createViteLogger);

const makeOptions = (): Options =>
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
  }) as Options;

describe('createViteServer', () => {
  beforeEach(() => {
    commonConfigMock.mockResolvedValue({});
    createViteLoggerMock.mockResolvedValue({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    } as unknown as Awaited<ReturnType<typeof createViteLogger>>);
    createServerMock.mockImplementation(async () => ({}) as unknown as ViteDevServer);
  });

  it('does not set a WebSocket port so the HMR client uses the page port', async () => {
    const devServer = createHttpServer();
    await createViteServer(makeOptions(), devServer);

    expect(createServerMock).toHaveBeenCalledTimes(1);
    expect(createServerMock.mock.lastCall?.[0]?.server).toEqual(
      expect.objectContaining(devServerWsOptions({ server: devServer }))
    );
  });
});
