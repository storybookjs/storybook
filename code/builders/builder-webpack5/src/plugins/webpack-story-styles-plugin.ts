import { createHash } from 'node:crypto';

import type { NormalizedStoriesSpecifier } from 'storybook/internal/types';

import type HtmlWebpackPlugin from 'html-webpack-plugin';
import { normalize, relative } from 'pathe';
import type { Compilation, Compiler, Module, NormalModule } from 'webpack';

const PLUGIN_NAME = 'WebpackStoryStylesPlugin';
const RUNTIME_ASSET_NAME = 'storybook-story-styles-runtime.js';
const STYLES_MAP_ASSET_NAME = 'storybook-story-styles.json';
const STYLE_LOADER_RE = /(?:^|[/\\])style-loader(?:[/\\]|$)/;
const SKIP_INJECT_TYPES = new Set([
  'singletonStyleTag',
  'lazyStyleTag',
  'lazyAutoStyleTag',
  'lazySingletonStyleTag',
]);

export interface WebpackStoryStylesPluginOptions {
  stories: NormalizedStoriesSpecifier[];
  workingDir?: string;
}

export function getModuleStyleId(identifier: string): string {
  return createHash('sha256').update(identifier).digest('hex').slice(0, 12);
}

export function toStoryImportPath(resourcePath: string, workingDir = process.cwd()): string {
  const rel = normalize(relative(workingDir, resourcePath));
  return rel.startsWith('.') ? rel : `./${rel}`;
}

function getInjectType(options: unknown): string | undefined {
  if (typeof options === 'object' && options !== null && 'injectType' in options) {
    const value = (options as { injectType?: unknown }).injectType;
    return typeof value === 'string' ? value : undefined;
  }
  return undefined;
}

function isManagedStyleLoader(loader: { loader?: unknown; options?: unknown }): boolean {
  if (typeof loader.loader !== 'string' || !STYLE_LOADER_RE.test(loader.loader)) {
    return false;
  }
  const injectType = getInjectType(loader.options);
  return !injectType || !SKIP_INJECT_TYPES.has(injectType);
}

function getStyleLoaderModuleId(mod: Module): string | null {
  const normalMod = mod as NormalModule;
  if (!Array.isArray(normalMod.loaders)) {
    return null;
  }
  if (!normalMod.loaders.some((loader) => isManagedStyleLoader(loader))) {
    return null;
  }
  return getModuleStyleId(normalMod.identifier());
}

export function collectWebpackStoryCssMap(
  compilation: Compilation,
  stories: NormalizedStoriesSpecifier[],
  workingDir = process.cwd()
): Record<string, string[]> {
  const entryCssFiles = new Set<string>();
  for (const entrypoint of compilation.entrypoints.values()) {
    for (const chunk of entrypoint.chunks) {
      for (const file of chunk.files) {
        if (file.endsWith('.css')) {
          entryCssFiles.add(file);
        }
      }
    }
  }

  const storyCssMap: Record<string, string[]> = {};

  for (const mod of compilation.modules) {
    const normalMod = mod as NormalModule;
    const resource = normalMod.resource;
    if (!resource) {
      continue;
    }

    const importPath = toStoryImportPath(resource, workingDir);
    if (!stories.some((specifier) => specifier.importPathMatcher.test(importPath))) {
      continue;
    }

    const styleIds = new Set<string>();
    const visited = new Set<Module>();
    const queue: Module[] = [mod];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) {
        continue;
      }
      visited.add(current);

      const styleId = getStyleLoaderModuleId(current);
      if (styleId) {
        styleIds.add(styleId);
      }

      if (compilation.chunkGraph) {
        for (const chunk of compilation.chunkGraph.getModuleChunksIterable(current)) {
          for (const file of chunk.files) {
            if (file.endsWith('.css') && !entryCssFiles.has(file)) {
              styleIds.add(file);
            }
          }
        }
      }

      for (const connection of compilation.moduleGraph.getOutgoingConnections(current)) {
        if (connection.module && !visited.has(connection.module)) {
          queue.push(connection.module);
        }
      }
    }

    storyCssMap[importPath] = Array.from(styleIds);
  }

  return storyCssMap;
}

function getRuntimeScript(): string {
  return `
(function () {
  var mapPromise = null;
  var cachedMap = null;
  function fetchMap() {
    if (!mapPromise) {
      mapPromise = fetch('./${STYLES_MAP_ASSET_NAME}', { cache: 'no-store' })
        .then(function (res) {
          return res.ok ? res.json() : {};
        })
        .catch(function () {
          return {};
        })
        .then(function (data) {
          cachedMap = data || {};
          return cachedMap;
        });
    }
    return mapPromise;
  }
  function normalizeCssHref(href) {
    try {
      return new URL(href, globalThis.location.href).pathname;
    } catch (e) {
      return href;
    }
  }
  globalThis.__STORYBOOK_STORY_STYLES__ = {
    getStylesForImportPath: async function (importPath) {
      var map = cachedMap || (await fetchMap());
      if (!Object.prototype.hasOwnProperty.call(map, importPath)) {
        mapPromise = null;
        map = await fetchMap();
      }
      var items = map[importPath] || [];
      return items.map(function (item) {
        return item.endsWith('.css') ? normalizeCssHref(item) : item;
      });
    },
    getElementStyleId: function (el) {
      var styleId = el.getAttribute('data-sb-style-id');
      if (styleId) return styleId;
      if (el.tagName === 'LINK') {
        var href = el.getAttribute('href');
        return href ? normalizeCssHref(href) : null;
      }
      return null;
    },
    invalidate: function () {
      mapPromise = null;
      cachedMap = null;
    },
  };
})();
`.trim();
}

export class WebpackStoryStylesPlugin {
  private stories: NormalizedStoriesSpecifier[];

  private workingDir: string;

  constructor(options: WebpackStoryStylesPluginOptions) {
    this.stories = options.stories;
    this.workingDir = options.workingDir ?? process.cwd();
  }

  private getHtmlWebpackPlugin(compiler: Compiler): typeof HtmlWebpackPlugin | null {
    try {
      const constructor = compiler.options.plugins.find(
        (p) => p?.constructor?.name === 'HtmlWebpackPlugin'
      )?.constructor;

      if (!constructor) {
        return require('html-webpack-plugin');
      }
      return constructor as typeof HtmlWebpackPlugin;
    } catch {
      return null;
    }
  }

  public apply(compiler: Compiler): void {
    const HtmlWebpackPluginCtor = this.getHtmlWebpackPlugin(compiler);
    const { Compilation, NormalModule, sources } = compiler.webpack;

    compiler.hooks.thisCompilation.tap(PLUGIN_NAME, (compilation) => {
      NormalModule.getCompilationHooks(compilation).beforeLoaders.tap(
        PLUGIN_NAME,
        (loaders, normalModule) => {
          for (let i = 0; i < loaders.length; i += 1) {
            const loader = loaders[i];
            if (!isManagedStyleLoader(loader)) {
              continue;
            }
            const existingOptions =
              typeof loader.options === 'object' && loader.options !== null ? loader.options : {};
            const existingAttributes =
              typeof existingOptions.attributes === 'object' && existingOptions.attributes !== null
                ? existingOptions.attributes
                : {};
            loaders[i] = {
              ...loader,
              options: {
                ...existingOptions,
                attributes: {
                  ...existingAttributes,
                  'data-sb-style-id': getModuleStyleId(normalModule.identifier()),
                },
              },
            };
          }
        }
      );

      compilation.hooks.processAssets.tap(
        {
          name: PLUGIN_NAME,
          stage: Compilation.PROCESS_ASSETS_STAGE_SUMMARIZE,
        },
        () => {
          const storyCssMap = collectWebpackStoryCssMap(compilation, this.stories, this.workingDir);
          const source = new sources.RawSource(JSON.stringify(storyCssMap));
          if (compilation.getAsset(STYLES_MAP_ASSET_NAME)) {
            compilation.updateAsset(STYLES_MAP_ASSET_NAME, source);
          } else {
            compilation.emitAsset(STYLES_MAP_ASSET_NAME, source);
          }
        }
      );
    });

    if (HtmlWebpackPluginCtor) {
      compiler.hooks.compilation.tap(PLUGIN_NAME, (compilation) => {
        HtmlWebpackPluginCtor.getHooks(compilation).beforeAssetTagGeneration.tapAsync(
          PLUGIN_NAME,
          (data, cb) => {
            try {
              if (!compilation.getAsset(RUNTIME_ASSET_NAME)) {
                compilation.emitAsset(
                  RUNTIME_ASSET_NAME,
                  new sources.RawSource(getRuntimeScript())
                );
                data.assets.js.unshift(RUNTIME_ASSET_NAME);
              }
              cb(null, data);
            } catch (error) {
              cb(error as Error);
            }
          }
        );
      });
    }
  }
}
