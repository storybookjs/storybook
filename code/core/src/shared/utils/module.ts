import { existsSync, statSync } from 'node:fs';
import nodeModule, { createRequire } from 'node:module';
import { win32 } from 'node:path/win32';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { resolveModulePath } from 'exsolve';
import { dirname, join } from 'pathe';

import { jsModuleExtensions } from '../constants/extensions.ts';

/**
 * This is just an alias for import.meta.resolve. It makes it possible to mock it in Vitest with
 * module-mocking, as Vitest currently does not support import.meta.resolve in tests.
 *
 * @see https://github.com/vitest-dev/vitest/issues/6953
 */
export const importMetaResolve = (...args: Parameters<ImportMeta['resolve']>) => {
  if (typeof import.meta.resolve !== 'function' && process.env.VITEST === 'true') {
    // This should only ever happen in our internal Vitest unit tests. This specific warning is silenced globally in vitest-setup.ts.
    // If anyone sees this warning, it means that this function was used in Vitest, but not our Vitest.
    console.warn(
      "importMetaResolve from within Storybook is being used in a Vitest test, but it shouldn't be. Please report this at https://github.com/storybookjs/storybook/issues/new?template=bug_report.yml"
    );
    return pathToFileURL(args[0]).href;
  }
  return import.meta.resolve(...args);
};

/** Resolves the directory of a given package, by resolving its package.json file. */
export const resolvePackageDir = (
  pkg: Parameters<ImportMeta['resolve']>[0],
  parent?: Parameters<ImportMeta['resolve']>[0]
) => {
  try {
    return dirname(fileURLToPath(importMetaResolve(join(pkg, 'package.json'), parent)));
  } catch {
    try {
      // Necessary fallback for Bun runtime
      return dirname(fileURLToPath(importMetaResolve(join(pkg, 'package.json'))));
    } catch {
      // Fallback using require.resolve for strict pnpm environments where import.meta.resolve may fail
      const req = createRequire(parent ?? import.meta.url);
      return dirname(req.resolve(join(pkg, 'package.json')));
    }
  }
};

/**
 * Whether Storybook loads TypeScript through `module.registerHooks()` on this Node.js version.
 * A plain major check keeps semver out of this module, which other packages bundle from source.
 */
export const usesRegisterHooks = (nodeVersion: string) => Number(nodeVersion.split('.')[0]) >= 26;

let typescriptLoaderRegistration: Promise<void> | null = null;
let typescriptLoaderRegistrationError: unknown = null;

function registerTypescriptLoader() {
  typescriptLoaderRegistration ??= (async () => {
    if (usesRegisterHooks(process.versions.node)) {
      try {
        const { load } = await import('storybook/internal/bin/loader');
        nodeModule.registerHooks({ load });
        return;
      } catch {
        // Fallback in case nodejs/node#62786 caused an exception
      }
    }

    const typescriptLoaderUrl = importMetaResolve('storybook/internal/bin/loader');
    nodeModule.register(typescriptLoaderUrl, import.meta.url);
  })().catch(async (error) => {
    typescriptLoaderRegistrationError = error;
    // Lazy import: this module is also loaded by build scripts under plain Node while core's dist
    // does not exist yet, where a top-level import would fail to resolve.
    const { logger } = await import('storybook/internal/node-logger');
    // Some runtimes (e.g. Jest's sandbox) forbid module hooks; importing may still succeed without them.
    logger.debug(`Storybook's TypeScript loader hooks could not be registered: ${error}`);
  });
  return typescriptLoaderRegistration;
}

/**
 * `--config-loader` only sets this variable, so every process Storybook starts, and every tool that
 * loads the config without the core CLI, makes the same choice.
 */
export const CONFIG_LOADER_ENV = 'STORYBOOK_CONFIG_LOADER';
export const configLoaders = ['transform', 'native'] as const;
type ConfigLoader = (typeof configLoaders)[number];

async function getConfigLoader(): Promise<ConfigLoader> {
  const value = process.env[CONFIG_LOADER_ENV] || 'transform';
  if (!configLoaders.includes(value as ConfigLoader)) {
    const { InvalidConfigLoaderError } = await import('storybook/internal/server-errors');
    throw new InvalidConfigLoaderError({ value, env: CONFIG_LOADER_ENV, loaders: configLoaders });
  }
  if (value === 'native' && !process.features.typescript) {
    const { NativeConfigLoaderError } = await import('storybook/internal/server-errors');
    throw new NativeConfigLoaderError({
      reason: `Node.js ${process.version} does not strip TypeScript types, or has it turned off. The native config loader needs Node.js 22.18 or later.`,
      env: CONFIG_LOADER_ENV,
    });
  }
  return value as ConfigLoader;
}

const typescriptFile = /\.[cm]?tsx?$/;
const jsToTypescript: Record<string, string[]> = {
  '.js': ['.ts', '.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
  '.jsx': ['.tsx'],
};

/**
 * Whether the default loader would have found a file for this missing path: it adds a missing
 * extension and maps `.js` to `.ts`, for relative imports only.
 */
function defaultLoaderFinds(missingPath: string) {
  const extension = missingPath.match(/\.[cm]?jsx?$/)?.[0];
  const candidates = extension
    ? jsToTypescript[extension].map((ts) => missingPath.slice(0, -extension.length) + ts)
    : ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'].map(
        (ext) => missingPath + ext
      );
  return candidates.some((candidate) => existsSync(candidate));
}

/** Says which limit of Node's type stripping an import error comes from, if it comes from one. */
export function explainNativeLoadError(error: unknown): string | undefined {
  if (!(error instanceof Error)) {
    return undefined;
  }
  // For syntax and linking errors, Node puts the failing file and line first in the stack.
  const failingFile = error.stack?.split('\n')[0].replace(/(\?[^:]*)?:\d+$/, '') ?? '';
  switch ((error as NodeJS.ErrnoException).code) {
    case 'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX':
      return 'Node.js only removes types; it cannot run TypeScript that needs a transform, such as `enum`, `namespace` or constructor parameter properties.';
    case 'ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING':
      return 'Node.js does not run TypeScript files from node_modules.';
    case 'ERR_UNKNOWN_FILE_EXTENSION':
      return 'Node.js cannot run this file type natively, such as `.tsx`.';
    case 'ERR_MODULE_NOT_FOUND': {
      const [, missingPath, importer] =
        error.message.match(/^Cannot find module '(.+)' imported from (.+)$/m) ?? [];
      if (
        missingPath &&
        typescriptFile.test(importer) &&
        !/[\\/]node_modules[\\/]/.test(missingPath) &&
        defaultLoaderFinds(missingPath)
      ) {
        return 'Node.js does not guess file names: a relative import needs the real file and extension, such as `./utils.ts` instead of `./utils` or `./utils.js`.';
      }
      return undefined;
    }
  }
  if (!(error instanceof SyntaxError) || !typescriptFile.test(failingFile)) {
    return undefined;
  }
  const missingExport = error.message.match(/does not provide an export named '(.+)'/)?.[1];
  if (missingExport) {
    return `Node.js keeps imports of types. If \`${missingExport}\` is only a type, import it with \`import type\`.`;
  }
  if (
    /Cannot use import statement outside a module|Unexpected token 'export'/.test(error.message)
  ) {
    return 'Node.js runs a `.ts` file as CommonJS unless the nearest package.json has `"type": "module"`. Add that field, or rename the file to `.mts`.';
  }
  return undefined;
}

/**
 * Dynamically imports a module with TypeScript support, falling back to require if necessary.
 *
 * @example Import a TypeScript preset
 *
 * ```ts
 * const preset = await importModule('./my-preset.ts');
 * // Returns the default export or the entire module
 * ```
 *
 * @example Import a JavaScript addon
 *
 * ```ts
 * const addon = await importModule('@storybook/addon-essentials');
 * // Returns the default export or the entire module
 * ```
 */
export async function importModule(
  path: string,
  { skipCache = false }: { skipCache?: boolean } = {}
) {
  const configLoader = await getConfigLoader();
  if (configLoader === 'transform') {
    await registerTypescriptLoader();
  }

  let mod;
  try {
    const resolvedPath = win32.isAbsolute(path) ? pathToFileURL(path).href : path;
    // When applicable, add a hash to the import URL to bypass cache
    const importUrl = skipCache ? `${resolvedPath}?${Date.now()}` : resolvedPath;
    mod = await import(importUrl);
  } catch (importError) {
    try {
      // fallback to require to support older behavior
      // this is relevant for presets that are only available with the "require" condition in a package's export map
      const require = createRequire(import.meta.url);
      if (skipCache) {
        delete require.cache[require.resolve(path)];
      }
      mod = require(path);
    } catch (requireError) {
      /*
        If everything fails, throw the original import error, as the require error won't be helpful
        in Node 20 requireError will always be "Error [ERR_REQUIRE_CYCLE_MODULE]: Cannot require() ES Module"
        in Node 22 requireError will always be "Error [ERR_INTERNAL_ASSERTION]: Unexpected module status 5. Cannot require() ES Module"
      */
      // If hook registration failed earlier (e.g. a broken install), attach it as the cause so the
      // real problem is visible behind the generic import error.
      if (typescriptLoaderRegistrationError && importError instanceof Error) {
        importError.cause = typescriptLoaderRegistrationError;
      }
      const reason = configLoader === 'native' && explainNativeLoadError(importError);
      if (reason) {
        const { NativeConfigLoaderError } = await import('storybook/internal/server-errors');
        throw new NativeConfigLoaderError({
          reason,
          env: CONFIG_LOADER_ENV,
          error: importError as Error,
        });
      }
      throw importError;
    }
  }
  return mod.default ?? mod;
}

/**
 * Safely resolves a module specifier to its absolute file path.
 *
 * Attempts to resolve the given module specifier by trying different file extensions until a valid
 * file is found. Returns undefined if the module cannot be resolved.
 *
 * Optionally pass in a list of file extensions to try, defaulting to `.mjs`, `.js`, and `.cjs`.
 *
 * @example
 *
 * ```typescript
 * // Resolve a relative module
 * const path = safeResolveModule({
 *   specifier: './utils',
 *   parent: import.meta.url,
 * });
 *
 * // Resolve with custom extensions
 * const path = safeResolveModule({
 *   specifier: './config',
 *   extensions: ['.json', '.js'],
 * });
 * ```
 */
export const safeResolveModule = ({
  specifier,
  parent,
  extensions = [...jsModuleExtensions],
}: {
  specifier: string;
  parent?: string;
  extensions?: string[];
}) => {
  try {
    const resolvedPath = resolveModulePath(specifier, {
      from: parent,
      extensions: [''].concat(extensions),
    });
    if (statSync(resolvedPath).isFile()) {
      return resolvedPath;
    }
  } catch (e: any) {}
};
