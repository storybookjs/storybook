import { beforeEach, describe, expect, it, vi } from 'vitest';

import type loadJsConfig from 'next/dist/build/load-jsconfig.js';
import type { NextConfigComplete } from 'next/dist/server/config-shared.js';

vi.mock('next/dist/build/load-jsconfig.js', () => ({
  default: vi.fn(),
}));

vi.mock('next/dist/build/swc/index.js', () => ({
  transform: vi.fn(),
}));

vi.mock('../../utils/nextjs', () => ({
  findNextDirectories: vi.fn(),
  loadClosestPackageJson: vi.fn(),
  loadSWCBindingsEagerly: vi.fn(),
}));

vi.mock('../../utils/swc/transform', () => ({
  getVitestSWCTransformConfig: vi.fn(),
}));

const createPromiseWithResolvers = <T>() => {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

const nextConfig: NextConfigComplete = {
  // Only the fields read by our code under test are populated here.
  experimental: {
    swcPlugins: [],
  },
  modularizeImports: undefined,
  compiler: undefined,
  distDir: '.next',
  // biome-ignore lint/suspicious/noExplicitAny: we only need a partial shape for this test
} as any;

describe('vitePluginNextSwc env detection', () => {
  const setupMocks = async () => {
    const loadJsConfigModule = await import('next/dist/build/load-jsconfig.js');
    vi.mocked(loadJsConfigModule.default).mockResolvedValue({
      useTypeScript: true,
      jsConfig: { compilerOptions: {} },
      resolvedBaseUrl: undefined,
    } as unknown as Awaited<ReturnType<typeof loadJsConfig>>);

    const NextUtils = await import('../../utils/nextjs.ts');
    vi.mocked(NextUtils.findNextDirectories).mockReturnValue({
      pagesDir: '/pages',
      appDir: '/app',
    });
    vi.mocked(NextUtils.loadClosestPackageJson).mockResolvedValue({
      type: 'module',
    });
    vi.mocked(NextUtils.loadSWCBindingsEagerly).mockResolvedValue(undefined);

    const swc = await import('next/dist/build/swc/index.js');
    vi.mocked(swc.transform).mockResolvedValue({
      code: 'export {}',
      map: null,
    });

    const swcTransform = await import('../../utils/swc/transform.ts');
    vi.mocked(swcTransform.getVitestSWCTransformConfig).mockResolvedValue(
      // biome-ignore lint/suspicious/noExplicitAny: <explanation>
      {} as any
    );
  };

  it('treats Storybook-like Vite config (no `test` field) as browser, not server', async () => {
    // In Storybook, VITEST is not set; in our unit test runner it is, so we explicitly simulate Storybook.
    process.env.VITEST = 'false';
    vi.resetModules();
    await setupMocks();

    const { vitePluginNextSwc } = await import('./plugin.ts');

    const nextConfigResolver = createPromiseWithResolvers<NextConfigComplete>();
    nextConfigResolver.resolve(nextConfig);

    const plugin = vitePluginNextSwc('/root', nextConfigResolver);

    await plugin.config?.({}, { mode: 'development' } as never);

    await plugin.transform?.call(
      { getCombinedSourcemap: () => null } as unknown as ThisParameterType<
        NonNullable<typeof plugin.transform>
      >,
      'export const x = typeof window;',
      '/src/example.ts'
    );

    const swcTransform = await import('../../utils/swc/transform.ts');
    const lastCallArg = vi.mocked(swcTransform.getVitestSWCTransformConfig).mock.calls.at(-1)?.[0];

    expect(lastCallArg?.isServerEnvironment).toBe(false);
  });

  it('treats Vitest node environment as server', async () => {
    process.env.VITEST = 'true';
    vi.resetModules();
    await setupMocks();

    const { vitePluginNextSwc } = await import('./plugin.ts');

    const nextConfigResolver = createPromiseWithResolvers<NextConfigComplete>();
    nextConfigResolver.resolve(nextConfig);

    const plugin = vitePluginNextSwc('/root', nextConfigResolver);

    await plugin.config?.({ test: { environment: 'node' } }, {
      mode: 'development',
    } as never);

    await plugin.transform?.call(
      { getCombinedSourcemap: () => null } as unknown as ThisParameterType<
        NonNullable<typeof plugin.transform>
      >,
      'export const x = typeof window;',
      '/src/example.ts'
    );

    const swcTransform = await import('../../utils/swc/transform.ts');
    const lastCallArg = vi.mocked(swcTransform.getVitestSWCTransformConfig).mock.calls.at(-1)?.[0];

    expect(lastCallArg?.isServerEnvironment).toBe(true);
  });
});

describe('vitePluginNextSwc source maps', () => {
  const getCombinedSourcemap = vi.fn();

  const transformWith = async (resolvedConfig: {
    command: string;
    build: { sourcemap: unknown };
  }) => {
    process.env.VITEST = 'false';
    vi.resetModules();

    const { vitePluginNextSwc } = await import('./plugin.ts');
    const nextConfigResolver = createPromiseWithResolvers<NextConfigComplete>();
    nextConfigResolver.resolve(nextConfig);
    const plugin = vitePluginNextSwc('/root', nextConfigResolver);

    await plugin.config?.({}, { mode: 'production' } as never);
    plugin.configResolved?.(resolvedConfig as never);
    await plugin.transform?.call(
      { getCombinedSourcemap } as unknown as ThisParameterType<
        NonNullable<typeof plugin.transform>
      >,
      'export const x = 1;',
      '/src/example.ts'
    );

    const swcTransform = await import('../../utils/swc/transform.ts');
    return vi.mocked(swcTransform.getVitestSWCTransformConfig).mock.calls.at(-1)?.[0];
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    getCombinedSourcemap.mockReturnValue({ mappings: 'AAAA' });

    const loadJsConfigModule = await import('next/dist/build/load-jsconfig.js');
    vi.mocked(loadJsConfigModule.default).mockResolvedValue({
      jsConfig: { compilerOptions: {} },
      resolvedBaseUrl: undefined,
    } as unknown as Awaited<ReturnType<typeof loadJsConfig>>);

    const NextUtils = await import('../../utils/nextjs.ts');
    vi.mocked(NextUtils.findNextDirectories).mockReturnValue({
      pagesDir: '/pages',
      appDir: '/app',
    });

    const swc = await import('next/dist/build/swc/index.js');
    vi.mocked(swc.transform).mockResolvedValue({ code: 'export {}', map: null });
  });

  it('skips source maps in a build that writes none', async () => {
    const options = await transformWith({ command: 'build', build: { sourcemap: false } });

    expect(getCombinedSourcemap).not.toHaveBeenCalled();
    expect(options).toMatchObject({ inputSourceMap: undefined, sourceMaps: false });
  });

  it.each([true, 'inline', 'hidden'])(
    'keeps source maps in a build with sourcemap %s',
    async (sourcemap) => {
      const options = await transformWith({ command: 'build', build: { sourcemap } });

      expect(options).toMatchObject({ inputSourceMap: { mappings: 'AAAA' }, sourceMaps: true });
    }
  );

  it('keeps source maps in dev', async () => {
    const options = await transformWith({ command: 'serve', build: { sourcemap: false } });

    expect(options).toMatchObject({ inputSourceMap: { mappings: 'AAAA' }, sourceMaps: true });
  });
});
