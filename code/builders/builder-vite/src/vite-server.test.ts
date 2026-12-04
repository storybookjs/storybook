import { createServer as createHttpServer } from 'node:http';

import { Channel } from 'storybook/internal/channels';
import type { Options, Presets } from 'storybook/internal/types';

import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import { expect, it, vi } from 'vitest';

import { createViteServer } from './vite-server.ts';

vi.mock(import('vite'), async (importOriginal) => ({
  ...(await importOriginal()),
  createServer: vi.fn(),
  loadConfigFromFile: vi.fn(async () => null),
}));

it('warms up the preview entry once the dev server listens, without waiting for it', async () => {
  const warmupRequest = vi.fn(() => new Promise<void>(() => {}));
  const server = { environments: { client: { warmupRequest } } } as unknown as ViteDevServer;
  vi.mocked(createServer).mockResolvedValue(server);
  const devServer = createHttpServer();

  const created = await createViteServer(
    {
      configType: 'DEVELOPMENT',
      configDir: '',
      channel: new Channel({}),
      presets: {
        apply: async (key: string, config: unknown) =>
          ({ core: { builder: {} }, viteFinal: config })[key],
      } as Presets,
    } as Options,
    devServer
  );

  expect(created).toBe(server);
  expect(warmupRequest).not.toHaveBeenCalled();

  devServer.emit('listening');

  expect(warmupRequest).toHaveBeenCalledExactlyOnceWith(
    '\0virtual:/@storybook/builder-vite/vite-app.js'
  );
});
