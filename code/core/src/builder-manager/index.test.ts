import { rm } from 'node:fs/promises';

import { beforeEach, expect, it, vi } from 'vitest';

import type { Ref } from 'storybook/internal/types';

import { start } from './index.ts';
import type { BuilderStartOptions } from './types.ts';
import { getData } from './utils/data.ts';
import { readOrderedFiles } from './utils/files.ts';
import { buildFrameworkGlobalsFromOptions } from './utils/framework.ts';

// `start` clears the addons directory, so `rm` must not reach the disk.
vi.mock('node:fs/promises', { spy: true });
vi.mock('./utils/data.ts', { spy: true });
vi.mock('./utils/files.ts', { spy: true });
vi.mock('./utils/framework.ts', { spy: true });

type Handler = (...args: unknown[]) => unknown;
type Data = Awaited<ReturnType<typeof getData>>;

const dataWith = (overrides: Record<string, unknown>) =>
  ({
    config: { outdir: '/sb-addons' },
    instance: async () => ({ outputFiles: [] }),
    template: Promise.resolve('<%- head %><%- globals.REFS %>'),
    title: Promise.resolve('Example'),
    favicon: Promise.resolve('favicon.svg'),
    customHead: Promise.resolve(''),
    features: Promise.resolve({}),
    logLevel: Promise.resolve('info'),
    docsOptions: Promise.resolve({}),
    tagsOptions: Promise.resolve({}),
    ...overrides,
  }) as unknown as Data;

const startWith = (routes: Map<string, Handler>) =>
  start({
    startTime: process.hrtime(),
    options: { quiet: true },
    router: { use: (path: string, handler: Handler) => routes.set(path, handler) },
  } as unknown as BuilderStartOptions);

// What `getData` resolves to; each test sets its own.
let data: Data;

beforeEach(() => {
  data = dataWith({});
  vi.mocked(getData).mockImplementation(async () => data);
  vi.mocked(rm).mockResolvedValue();
  vi.mocked(readOrderedFiles).mockResolvedValue({ cssFiles: [], jsFiles: [] });
  vi.mocked(buildFrameworkGlobalsFromOptions).mockResolvedValue({});
});

it('starts before the ref check answers, and the page waits for it', async () => {
  const refs = Promise.withResolvers<Record<string, Ref>>();
  data = dataWith({ refs: refs.promise });

  const routes = new Map<string, Handler>();
  await startWith(routes);

  const res = { setHeader: vi.fn(), write: vi.fn(), end: vi.fn() };
  const served = routes.get('/')!({ url: '/' }, res, vi.fn());
  await new Promise(setImmediate);
  expect(res.end).not.toHaveBeenCalled();

  refs.resolve({
    icons: {
      id: 'icons',
      title: 'Icons',
      url: 'https://example.com',
      version: '1.0.0',
      type: 'server-checked',
    },
  });
  await served;
  expect(res.write).toHaveBeenCalledWith(expect.stringContaining('"type": "server-checked"'));
  expect(res.end).toHaveBeenCalled();
});

it('fails the start when the page cannot be rendered, without waiting for the ref check', async () => {
  data = dataWith({
    refs: new Promise(() => {}),
    customHead: Promise.resolve({ not: 'a string' }),
  });

  await expect(startWith(new Map())).rejects.toThrow(TypeError);
});
