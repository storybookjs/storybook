import { describe, expect, it } from 'vitest';

import type loadJsConfig from 'next/dist/build/load-jsconfig.js';
import type { NextConfigComplete } from 'next/dist/server/config-shared.js';

import { getVitestSWCTransformConfig } from './transform.ts';

const swcOptions = (sourceMaps: boolean) =>
  getVitestSWCTransformConfig({
    filename: '/root/src/example.ts',
    inputSourceMap: undefined,
    sourceMaps,
    isServerEnvironment: true,
    loadedJSConfig: { jsConfig: { compilerOptions: {} } } as Awaited<
      ReturnType<typeof loadJsConfig>
    >,
    nextDirectories: { pagesDir: undefined, appDir: undefined },
    nextConfig: { experimental: { swcPlugins: [] }, distDir: '.next' } as NextConfigComplete,
    rootDir: '/root',
    isDev: false,
    isEsmProject: true,
  });

describe('getVitestSWCTransformConfig', () => {
  it.each([true, false])('asks SWC for source maps: %s', async (sourceMaps) => {
    expect(await swcOptions(sourceMaps)).toMatchObject({ sourceMaps });
  });
});
