import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { NextConfigComplete } from 'next/dist/server/config-shared.js';
import type { Plugin, PluginOption } from 'vite';

const requireResolveMock = vi.hoisted(() => vi.fn((id: string) => `/resolved/${id}`));
const loadConfigMock = vi.hoisted(() => vi.fn());
const loadJsConfigMock = vi.hoisted(() => vi.fn());
const loadJsConfigModule = vi.hoisted(() => ({
  defaultExport: { default: loadJsConfigMock } as unknown,
}));
const tsconfigPathsMock = vi.hoisted(() => vi.fn());
const getExecutionEnvironmentMock = vi.hoisted(() => vi.fn());
const getNextjsMajorVersionMock = vi.hoisted(() => vi.fn());
const getViteMajorVersionMock = vi.hoisted(() => vi.fn());

vi.mock('node:module', () => ({
  createRequire: () => ({
    resolve: requireResolveMock,
  }),
}));

vi.mock('next/dist/build/load-jsconfig.js', () => ({
  get default() {
    return loadJsConfigModule.defaultExport;
  },
}));

vi.mock('next/dist/server/config.js', () => ({
  default: loadConfigMock,
}));

vi.mock('vite-tsconfig-paths', () => ({
  default: tsconfigPathsMock,
}));

vi.mock('./plugins/next-dynamic/plugin', () => ({
  vitePluginNextDynamic: () => ({ name: 'next-dynamic' }),
}));

vi.mock('./plugins/next-env/plugin', () => ({
  vitePluginNextEnv: () => ({ name: 'next-env' }),
}));

vi.mock('./plugins/next-font/plugin', () => ({
  vitePluginNextFont: () => ({ name: 'next-font' }),
}));

vi.mock('./plugins/next-image/plugin', () => ({
  vitePluginNextImage: () => ({ name: 'next-image' }),
}));

vi.mock('./plugins/next-mocks/plugin', () => ({
  vitePluginNextMocks: () => ({ name: 'next-mocks' }),
}));

vi.mock('./plugins/next-swc/plugin', () => ({
  vitePluginNextSwc: () => ({ name: 'next-swc' }),
}));

vi.mock('./utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils.ts')>();

  return {
    ...actual,
    getExecutionEnvironment: getExecutionEnvironmentMock,
    getNextjsMajorVersion: getNextjsMajorVersionMock,
    getViteMajorVersion: getViteMajorVersionMock,
    get isVitestEnv() {
      return process.env.VITEST === 'true';
    },
  };
});

const nextConfig = {
  compiler: undefined,
  configFileName: 'next.config.mjs',
} as NextConfigComplete;

describe('VitePlugin', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    process.env.VITEST = 'false';

    loadJsConfigModule.defaultExport = { default: loadJsConfigMock };
    loadConfigMock.mockResolvedValue(nextConfig);
    loadJsConfigMock.mockResolvedValue({
      jsConfigPath: '/root/tsconfig.json',
    });
    tsconfigPathsMock.mockReturnValue({
      enforce: 'pre',
      name: 'vite-tsconfig-paths',
    });
    getExecutionEnvironmentMock.mockReturnValue('browser');
    getNextjsMajorVersionMock.mockReturnValue(16);
    getViteMajorVersionMock.mockReturnValue(7);
  });

  it('injects vite-tsconfig-paths on Vite 7 when load-jsconfig is a nested default export', async () => {
    const { default: VitePlugin } = await import('./index.ts');

    const plugins = VitePlugin({ dir: '/root' }) as [Promise<Plugin>, Plugin, ...PluginOption[]];
    const [tsconfigPluginPromise, configPlugin] = plugins;

    expect(loadConfigMock).not.toHaveBeenCalled();

    const tsconfigPlugin = await tsconfigPluginPromise;

    expect(loadConfigMock).toHaveBeenCalledTimes(1);
    expect(loadJsConfigMock).toHaveBeenCalledWith('/root', nextConfig);
    expect(tsconfigPathsMock).toHaveBeenCalledWith({
      projects: ['/root/tsconfig.json'],
      root: '/root',
    });
    expect(tsconfigPlugin).toMatchObject({ name: 'vite-tsconfig-paths' });
    const resolvedConfig = await (
      configPlugin.config as (config: Record<string, unknown>) => Promise<{
        resolve?: Record<string, unknown>;
      }>
    )({});
    expect(resolvedConfig).toMatchObject({
      resolve: {
        alias: expect.any(Array),
      },
    });
    expect(resolvedConfig.resolve).not.toHaveProperty('tsconfigPaths');
    expect(loadConfigMock).toHaveBeenCalledTimes(1);
  });

  it('preserves all vite-tsconfig-paths hooks on Vite 7 when awaited', async () => {
    const configResolved = vi.fn();
    const configureServer = vi.fn();
    const buildStart = vi.fn();
    const resolveId = vi.fn();

    tsconfigPathsMock.mockReturnValue({
      enforce: 'pre',
      name: 'vite-tsconfig-paths',
      configResolved,
      configureServer,
      buildStart,
      resolveId,
    });

    const { default: VitePlugin } = await import('./index.ts');

    const [tsconfigPluginPromise] = VitePlugin({ dir: '/root' }) as [
      Promise<Plugin>,
      Plugin,
      ...PluginOption[],
    ];

    expect(loadConfigMock).not.toHaveBeenCalled();

    const tsconfigPlugin = await tsconfigPluginPromise;

    (tsconfigPlugin.configResolved as (config: unknown) => void)({});
    (tsconfigPlugin.configureServer as (server: unknown) => void)({});
    (tsconfigPlugin.buildStart as (options: unknown) => void)({});
    (
      tsconfigPlugin.resolveId as (
        this: unknown,
        id: string,
        importer: string | undefined,
        options: Record<string, unknown>
      ) => unknown
    ).call({}, '@/Button', '/root/src/story.ts', {});

    expect(configResolved).toHaveBeenCalledTimes(1);
    expect(configureServer).toHaveBeenCalledTimes(1);
    expect(buildStart).toHaveBeenCalledTimes(1);
    expect(resolveId).toHaveBeenCalledTimes(1);
  });

  it('injects vite-tsconfig-paths when load-jsconfig is a function export', async () => {
    loadJsConfigModule.defaultExport = loadJsConfigMock;

    const { default: VitePlugin } = await import('./index.ts');

    const [tsconfigPluginPromise] = VitePlugin({ dir: '/root' }) as [
      Promise<Plugin>,
      Plugin,
      ...PluginOption[],
    ];
    await tsconfigPluginPromise;

    expect(loadJsConfigMock).toHaveBeenCalledWith('/root', nextConfig);
    expect(tsconfigPathsMock).toHaveBeenCalledWith({
      projects: ['/root/tsconfig.json'],
      root: '/root',
    });
  });

  it('does not call loadNextConfig at factory time even when next.config throws', async () => {
    const error = new Error('Missing REQUIRED_CMS_TOKEN for production build');
    loadConfigMock.mockRejectedValue(error);

    const { default: VitePlugin } = await import('./index.ts');

    const [tsconfigPluginPromise, configPlugin] = VitePlugin({ dir: '/root' }) as [
      Promise<Plugin>,
      Plugin,
      ...PluginOption[],
    ];

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadConfigMock).not.toHaveBeenCalled();

    await expect(tsconfigPluginPromise).rejects.toBe(error);
    await expect(
      (configPlugin.config as (config: Record<string, unknown>) => Promise<unknown>)({})
    ).rejects.toBe(error);
    expect(loadConfigMock).toHaveBeenCalledTimes(1);
  });

  it('does not call loadNextConfig at factory time on Vite 8 when next.config throws', async () => {
    getViteMajorVersionMock.mockReturnValue(8);
    loadConfigMock.mockRejectedValue(new Error('Missing REQUIRED_CMS_TOKEN for production build'));

    const { default: VitePlugin } = await import('./index.ts');

    const [tsconfigPlugin, configPlugin] = VitePlugin({ dir: '/root' }) as [
      null,
      Plugin,
      ...PluginOption[],
    ];

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(tsconfigPlugin).toBeNull();
    expect(loadConfigMock).not.toHaveBeenCalled();

    await expect(
      (configPlugin.config as (config: Record<string, unknown>) => Promise<unknown>)({})
    ).rejects.toThrow('Missing REQUIRED_CMS_TOKEN for production build');
    expect(loadConfigMock).toHaveBeenCalledTimes(1);
  });

  it('uses native tsconfig paths support on Vite 8 and newer', async () => {
    getViteMajorVersionMock.mockReturnValue(8);

    const { default: VitePlugin } = await import('./index.ts');

    const plugins = VitePlugin({ dir: '/root' });
    const configPlugin = plugins[1];
    const config = await configPlugin?.config?.({});

    expect(plugins[0]).toBeNull();
    expect(tsconfigPathsMock).not.toHaveBeenCalled();
    expect(config).toMatchObject({
      resolve: {
        alias: expect.any(Array),
        tsconfigPaths: true,
      },
    });
  });

  it('enables native tsconfig paths in Vitest environments on Vite 8', async () => {
    process.env.VITEST = 'true';
    getViteMajorVersionMock.mockReturnValue(8);

    const { default: VitePlugin } = await import('./index.ts');

    const plugins = VitePlugin({ dir: '/root' });
    const configPlugin = plugins[1];
    const config = await configPlugin?.config?.({});

    expect(config).toMatchObject({
      resolve: {
        tsconfigPaths: true,
      },
    });
    expect(config?.resolve).not.toHaveProperty('alias');
    expect(config?.test?.alias).toEqual(
      expect.objectContaining({
        'next/dist/compiled/react': '/resolved/next/dist/compiled',
        'next/dist/compiled/react-dom': '/resolved/next/dist/compiled',
      })
    );
  });
});
