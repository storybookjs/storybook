import { describe, expect, it } from 'vitest';

import type { NormalizedStoriesSpecifier } from 'storybook/internal/types';

import { join, normalize } from 'pathe';
import type { Compilation, Module } from 'webpack';

import webpack from 'webpack';

import {
  WebpackStoryStylesPlugin,
  collectWebpackStoryCssMap,
  getModuleStyleId,
  toStoryImportPath,
} from './webpack-story-styles-plugin.ts';

function createMockNormalModule(
  resource: string,
  options: { loaders?: Array<{ loader: string; options?: unknown }>; identifier?: string } = {}
): Module {
  const identifier = options.identifier ?? resource;
  return {
    resource,
    loaders: options.loaders ?? [],
    identifier: () => identifier,
  } as unknown as Module;
}

describe('WebpackStoryStylesPlugin helpers', () => {
  it('collects style-loader and extracted CSS assets per story while excluding entry CSS', () => {
    const workingDir = normalize('/project');
    const story1Path = normalize(join(workingDir, 'src/Story1.stories.ts'));
    const story2Path = normalize(join(workingDir, 'src/Story2.stories.ts'));
    const buttonPath = normalize(join(workingDir, 'src/Button.tsx'));
    const sharedCssPath = normalize(join(workingDir, 'src/Button.css'));
    const fooLessPath = normalize(join(workingDir, 'src/foo.less'));
    const barLessPath = normalize(join(workingDir, 'src/bar.less'));

    const sharedCssMod = createMockNormalModule(sharedCssPath, {
      loaders: [{ loader: '/node_modules/style-loader/dist/cjs.js' }],
    });
    const fooLessMod = createMockNormalModule(fooLessPath, {
      loaders: [{ loader: '/node_modules/style-loader/dist/cjs.js' }],
    });
    const barLessMod = createMockNormalModule(barLessPath, {
      loaders: [{ loader: '/node_modules/style-loader/dist/cjs.js' }],
    });
    const buttonMod = createMockNormalModule(buttonPath);
    const story1Mod = createMockNormalModule(story1Path);
    const story2Mod = createMockNormalModule(story2Path);

    const outgoing = new Map<Module, Array<{ module: Module }>>([
      [story1Mod, [{ module: buttonMod }, { module: fooLessMod }]],
      [story2Mod, [{ module: buttonMod }, { module: barLessMod }]],
      [buttonMod, [{ module: sharedCssMod }]],
      [sharedCssMod, []],
      [fooLessMod, []],
      [barLessMod, []],
    ]);

    const chunkFiles = new Map<Module, Set<string>>([
      [story1Mod, new Set(['main.css', 'story1.css'])],
      [story2Mod, new Set(['story2.css'])],
    ]);

    const mockCompilation = {
      entrypoints: new Map([['main', { chunks: [{ files: new Set(['main.css', 'main.js']) }] }]]),
      modules: new Set([story1Mod, story2Mod, buttonMod, sharedCssMod, fooLessMod, barLessMod]),
      moduleGraph: {
        getOutgoingConnections: (mod: Module) => outgoing.get(mod) ?? [],
      },
      chunkGraph: {
        getModuleChunksIterable: (mod: Module) => {
          const files = chunkFiles.get(mod);
          return files ? [{ files }] : [];
        },
      },
    } as unknown as Compilation;

    const stories: NormalizedStoriesSpecifier[] = [
      {
        titlePrefix: '',
        directory: './src',
        files: '**/*.stories.ts',
        importPathMatcher: /^\.\/src\/(?:.*\/)?[^/]*\.stories\.ts$/,
      },
    ];

    const result = collectWebpackStoryCssMap(mockCompilation, stories, workingDir);

    expect(result).toEqual({
      [toStoryImportPath(story1Path, workingDir)]: [
        'story1.css',
        getModuleStyleId(fooLessPath),
        getModuleStyleId(sharedCssPath),
      ],
      [toStoryImportPath(story2Path, workingDir)]: [
        'story2.css',
        getModuleStyleId(barLessPath),
        getModuleStyleId(sharedCssPath),
      ],
    });
  });

  it('tags style-loader modules with data-sb-style-id in beforeLoaders while skipping singleton/lazy loaders', () => {
    const workingDir = normalize('/project');
    const plugin = new WebpackStoryStylesPlugin({ stories: [], workingDir });
    type LoaderItem = { loader: string; options?: Record<string, unknown> };
    let beforeLoadersCallback:
      | ((loaders: LoaderItem[], normalModule: { identifier: () => string }) => void)
      | undefined;

    const fakeNormalModuleHooks = {
      beforeLoaders: {
        tap: (
          _name: string,
          cb: (loaders: LoaderItem[], normalModule: { identifier: () => string }) => void
        ) => {
          beforeLoadersCallback = cb;
        },
      },
    };
    const origGetHooks = webpack.NormalModule.getCompilationHooks;
    webpack.NormalModule.getCompilationHooks = (() =>
      fakeNormalModuleHooks) as unknown as typeof webpack.NormalModule.getCompilationHooks;

    try {
      const fakeCompiler = {
        options: { plugins: [] },
        webpack,
        hooks: {
          thisCompilation: {
            tap: (_name: string, cb: (compilation: unknown) => void) => {
              cb({
                hooks: {
                  processAssets: { tap: () => {} },
                },
              });
            },
          },
          compilation: { tap: () => {} },
        },
      } as unknown as Parameters<typeof plugin.apply>[0];

      plugin.apply(fakeCompiler);
      expect(beforeLoadersCallback).toBeDefined();

      const loaders: LoaderItem[] = [
        { loader: '/node_modules/style-loader/dist/cjs.js', options: { attributes: { a: '1' } } },
        { loader: '/node_modules/css-loader/dist/cjs.js' },
      ];
      beforeLoadersCallback!(loaders, { identifier: () => '/project/src/foo.less' });
      expect(loaders[0].options).toEqual({
        attributes: {
          a: '1',
          'data-sb-style-id': getModuleStyleId('/project/src/foo.less'),
        },
      });

      const lazyLoaders: LoaderItem[] = [
        {
          loader: '/node_modules/style-loader/dist/cjs.js',
          options: { injectType: 'lazyStyleTag' },
        },
      ];
      beforeLoadersCallback!(lazyLoaders, { identifier: () => '/project/src/lazy.css' });
      expect(lazyLoaders[0].options).toEqual({ injectType: 'lazyStyleTag' });
    } finally {
      webpack.NormalModule.getCompilationHooks = origGetHooks;
    }
  });
});
