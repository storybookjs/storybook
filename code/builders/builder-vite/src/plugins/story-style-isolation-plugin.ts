import type { IncomingMessage, ServerResponse } from 'node:http';

import type { StoryIndexGenerator } from 'storybook/internal/core-server';
import type { Options } from 'storybook/internal/types';

import { join, normalize } from 'pathe';
import type { ModuleNode, Plugin, ViteDevServer } from 'vite';

import { getUniqueImportPaths } from '../utils/unique-import-paths.ts';
import { SB_VIRTUAL_FILES, getResolvedVirtualModuleId } from '../virtual-file-names.ts';

const STORY_STYLES_VIRTUAL_ID = 'virtual:/@storybook/builder-vite/story-styles.js';
const RESOLVED_STORY_STYLES_VIRTUAL_ID = getResolvedVirtualModuleId(STORY_STYLES_VIRTUAL_ID);
const STORY_STYLES_ENDPOINT = '__storybook_story_styles__';
const MAP_PLACEHOLDER = '__SB_STORY_STYLES_MAP_PLACEHOLDER__';

const CSS_MODULE_RE = /\.(css|less|scss|sass|styl|stylus|pcss|postcss|sss)(\?.*)?$/i;
const NON_INJECTED_CSS_QUERY_RE = /[?&](inline|raw|url|direct)\b/i;
const SFC_STYLE_QUERY_RE = /[?&]type=style\b/i;

function normalizeLookupPath(filePath: string): string {
  const normalized = normalize(filePath);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function isCssStyleModule(mod: ModuleNode): boolean {
  const code = mod.transformResult?.code;
  if (typeof code === 'string') {
    return code.includes('__vite__updateStyle');
  }
  const id = mod.id ?? '';
  if (!id || NON_INJECTED_CSS_QUERY_RE.test(id)) {
    return false;
  }
  return CSS_MODULE_RE.test(id) || SFC_STYLE_QUERY_RE.test(id);
}

export function collectDevStoryCssIds(
  server: Pick<ViteDevServer, 'moduleGraph'>,
  importPath: string,
  cwd = process.cwd()
): string[] {
  const candidateIds = importPath.startsWith('virtual:')
    ? [getResolvedVirtualModuleId(importPath), importPath]
    : [normalize(join(cwd, importPath))];

  let rootModule: ModuleNode | undefined;
  for (const id of candidateIds) {
    rootModule = server.moduleGraph.getModuleById(id);
    if (rootModule) {
      break;
    }
  }

  if (!rootModule && !importPath.startsWith('virtual:')) {
    const targetNormalized = normalizeLookupPath(join(cwd, importPath));
    for (const [modId, mod] of server.moduleGraph.idToModuleMap.entries()) {
      if (normalizeLookupPath(modId) === targetNormalized) {
        rootModule = mod;
        break;
      }
    }
  }

  if (!rootModule) {
    return [];
  }

  const visited = new Set<ModuleNode>();
  const queue: ModuleNode[] = [rootModule];
  const cssIds: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) {
      continue;
    }
    visited.add(current);

    if (current !== rootModule && current.id && isCssStyleModule(current)) {
      cssIds.push(current.id);
    }

    for (const imported of current.importedModules) {
      if (!visited.has(imported)) {
        queue.push(imported);
      }
    }
  }

  return cssIds;
}

export interface ViteBundleChunkLike {
  type: 'chunk';
  fileName: string;
  isEntry?: boolean;
  facadeModuleId?: string | null;
  moduleIds?: string[];
  modules?: Record<string, unknown>;
  imports: string[];
  viteMetadata?: {
    importedCss?: Set<string>;
  };
}

export type ViteBundleLike = Record<string, ViteBundleChunkLike | { type: string }>;

export function collectBuiltStoryCssMap(
  bundle: ViteBundleLike,
  importPaths: string[],
  cwd = process.cwd()
): Record<string, string[]> {
  const chunksByFileName = new Map<string, ViteBundleChunkLike>();
  const moduleToChunk = new Map<string, ViteBundleChunkLike>();

  for (const output of Object.values(bundle)) {
    if (output.type !== 'chunk') {
      continue;
    }
    const chunk = output as ViteBundleChunkLike;
    chunksByFileName.set(chunk.fileName, chunk);
    if (chunk.facadeModuleId) {
      moduleToChunk.set(normalizeLookupPath(chunk.facadeModuleId), chunk);
    }
    const moduleIds = chunk.moduleIds ?? Object.keys(chunk.modules ?? {});
    for (const modId of moduleIds) {
      moduleToChunk.set(normalizeLookupPath(modId), chunk);
    }
  }

  const collectTransitiveCss = (startChunk: ViteBundleChunkLike): Set<string> => {
    const visited = new Set<string>();
    const queue: ViteBundleChunkLike[] = [startChunk];
    const css = new Set<string>();

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current.fileName)) {
        continue;
      }
      visited.add(current.fileName);

      if (current.viteMetadata?.importedCss) {
        for (const file of current.viteMetadata.importedCss) {
          css.add(file);
        }
      }

      for (const importedFile of current.imports) {
        const importedChunk = chunksByFileName.get(importedFile);
        if (importedChunk && !visited.has(importedChunk.fileName)) {
          queue.push(importedChunk);
        }
      }
    }

    return css;
  };

  const entryCss = new Set<string>();
  for (const chunk of chunksByFileName.values()) {
    if (chunk.isEntry) {
      for (const file of collectTransitiveCss(chunk)) {
        entryCss.add(file);
      }
    }
  }

  const storyCssMap: Record<string, string[]> = {};
  for (const importPath of importPaths) {
    const lookupKeys = importPath.startsWith('virtual:')
      ? [getResolvedVirtualModuleId(importPath), importPath]
      : [normalizeLookupPath(join(cwd, importPath))];

    let storyChunk: ViteBundleChunkLike | undefined;
    for (const key of lookupKeys) {
      storyChunk = moduleToChunk.get(key);
      if (storyChunk) {
        break;
      }
    }

    if (!storyChunk) {
      storyCssMap[importPath] = [];
      continue;
    }

    const css = Array.from(collectTransitiveCss(storyChunk)).filter((file) => !entryCss.has(file));
    storyCssMap[importPath] = css;
  }

  return storyCssMap;
}

function getEndpointPath(base: string): string {
  const normalizedBase = base === './' || !base ? '/' : base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${STORY_STYLES_ENDPOINT}`;
}

export function storyStyleIsolationPlugin(options: Options): Plugin {
  const storyIndexGeneratorPromise: Promise<StoryIndexGenerator> =
    options.presets.apply<StoryIndexGenerator>('storyIndexGenerator');
  let command: 'build' | 'serve' = 'serve';
  let base = '/';
  const resolvedAppId = getResolvedVirtualModuleId(SB_VIRTUAL_FILES.VIRTUAL_APP_FILE);

  return {
    name: 'storybook:story-style-isolation-plugin',
    enforce: 'post',
    configResolved(config) {
      command = config.command;
      base = config.base;
    },
    resolveId(source) {
      if (source === STORY_STYLES_VIRTUAL_ID) {
        return RESOLVED_STORY_STYLES_VIRTUAL_ID;
      }
      return undefined;
    },
    load(id) {
      if (id !== RESOLVED_STORY_STYLES_VIRTUAL_ID) {
        return undefined;
      }

      if (command === 'serve') {
        const endpoint = getEndpointPath(base);
        return `
const cache = new Map();
globalThis.__STORYBOOK_STORY_STYLES__ = {
  async getStylesForImportPath(importPath) {
    if (cache.has(importPath)) return cache.get(importPath);
    const res = await fetch(${JSON.stringify(endpoint)} + '?path=' + encodeURIComponent(importPath));
    if (!res.ok) return [];
    const styles = await res.json();
    cache.set(importPath, styles);
    return styles;
  },
  getElementStyleId(el) {
    return el.getAttribute('data-vite-dev-id');
  },
  invalidate() {
    cache.clear();
  },
};
`.trim();
      }

      return `
const STORY_CSS_MAP = "${MAP_PLACEHOLDER}";
const normalizeCssHref = (href) => {
  try {
    return new URL(href, globalThis.location.href).pathname;
  } catch {
    return href;
  }
};
const resolvedMap = Object.create(null);
if (STORY_CSS_MAP && typeof STORY_CSS_MAP === 'object') {
  for (const [importPath, files] of Object.entries(STORY_CSS_MAP)) {
    resolvedMap[importPath] = files.map((file) => normalizeCssHref(file));
  }
}
globalThis.__STORYBOOK_STORY_STYLES__ = {
  getStylesForImportPath(importPath) {
    return resolvedMap[importPath] ?? [];
  },
  getElementStyleId(el) {
    if (el.tagName !== 'LINK') return null;
    const href = el.getAttribute('href');
    return href ? normalizeCssHref(href) : null;
  },
};
`.trim();
    },
    transform(code, id) {
      if (id === resolvedAppId) {
        return {
          code: `import '${STORY_STYLES_VIRTUAL_ID}';\n${code}`,
          map: null,
        };
      }
      return undefined;
    },
    configureServer(server) {
      const endpoint = getEndpointPath(base);
      server.middlewares.use(
        endpoint,
        (req: IncomingMessage, res: ServerResponse, next: () => void) => {
          const url = new URL(req.url || '/', 'http://localhost');
          const importPath = url.searchParams.get('path');
          if (!importPath) {
            next();
            return;
          }
          const styles = collectDevStoryCssIds(server, importPath);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(styles));
        }
      );
    },
    async generateBundle(_outputOptions, bundle) {
      if (command !== 'build') {
        return;
      }
      const storyIndexGenerator = await storyIndexGeneratorPromise;
      const index = await storyIndexGenerator?.getIndex();
      if (!index) {
        return;
      }
      const storyCssMap = collectBuiltStoryCssMap(
        bundle as ViteBundleLike,
        getUniqueImportPaths(index)
      );
      const serialized = JSON.stringify(storyCssMap);
      const placeholderLiteral = `"${MAP_PLACEHOLDER}"`;

      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk' && output.code.includes(placeholderLiteral)) {
          output.code = output.code.replace(placeholderLiteral, serialized);
        }
      }
    },
  };
}
