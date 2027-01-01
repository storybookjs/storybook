import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Server } from 'node:http';

import type { Options, Presets } from 'storybook/internal/types';

import { createServer } from 'vite';

import { createViteServer } from './vite-server.ts';

vi.mock('vite', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vite')>()),
  createServer: vi.fn(async (config) => config),
}));
vi.mock('./vite-config.ts', () => ({ commonConfig: vi.fn(async () => ({})) }));
vi.mock('./logger.ts', () => ({ createViteLogger: vi.fn(async () => ({})) }));

const createServerMock = vi.mocked(createServer);

const optionsWith = (host: string | undefined, allowedHosts?: string[] | true): Options =>
  ({
    host,
    port: 6006,
    presets: {
      apply: async (key: string, config: unknown) => (key === 'core' ? { allowedHosts } : config),
    } as Presets,
  }) as Options;

const getAllowedHosts = async (host: string | undefined, allowedHosts?: string[] | true) => {
  await createViteServer(optionsWith(host, allowedHosts), {} as Server);
  return createServerMock.mock.calls.at(-1)?.[0]?.server?.allowedHosts;
};

describe('createViteServer allowedHosts', () => {
  beforeEach(() => {
    createServerMock.mockClear();
  });

  it('passes core.allowedHosts through when no host is set', async () => {
    expect(await getAllowedHosts(undefined, ['example.com'])).toEqual(['example.com']);
    expect(await getAllowedHosts(undefined)).toBeUndefined();
  });

  it('adds the --host hostname to the allowed hosts', async () => {
    expect(await getAllowedHosts('devbox.local')).toEqual(['devbox.local']);
    expect(await getAllowedHosts('devbox.local', ['example.com'])).toEqual([
      'example.com',
      'devbox.local',
    ]);
  });

  it('keeps allowedHosts: true as it is', async () => {
    expect(await getAllowedHosts('devbox.local', true)).toBe(true);
  });

  it('allows all hosts when bound to 0.0.0.0 with no allowed hosts', async () => {
    expect(await getAllowedHosts('0.0.0.0')).toBe(true);
    expect(await getAllowedHosts('0.0.0.0', [])).toBe(true);
  });

  it('keeps the allowed hosts as they are when bound to 0.0.0.0 with a list', async () => {
    expect(await getAllowedHosts('0.0.0.0', ['example.com'])).toEqual(['example.com']);
  });
});
