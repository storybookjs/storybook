import { existsSync, realpathSync, statSync } from 'node:fs';
import nodeModule, { createRequire } from 'node:module';
import { win32 } from 'node:path/win32';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { resolveModulePath } from 'exsolve';
import { dirname, isAbsolute, join, resolve } from 'pathe';

import { isPreservingSymlinks } from '../../common/utils/symlinks.ts';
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
 * First release per Node.js line in which a CommonJS module imported through in-thread hooks gets a
 * full `require` (nodejs/node#59929). Before it, `require.extensions` is undefined there, which
 * crashes packages such as `tsconfig-paths` (storybookjs/storybook#35951). Node 23 never got the
 * fix.
 */
const firstSafeReleases: Partial<Record<number, readonly [minor: number, patch: number]>> = {
  22: [22, 3],
  24: [11, 1],
  25: [1, 0],
};

/**
 * Whether Storybook loads TypeScript through in-thread `module.registerHooks()` on this Node.js
 * version, instead of a `module.register()` hooks worker that every later import has to wait on.
 * Parsed by hand to keep semver out of this module, which other packages bundle from source.
 */
export const usesRegisterHooks = (nodeVersion: string) => {
  const [major, minor, patch] = nodeVersion.split('.').map((part) => parseInt(part, 10));
  if (major >= 26) {
    return true;
  }
  const firstSafe = firstSafeReleases[major];
  if (!firstSafe) {
    return false;
  }
  const [safeMinor, safePatch] = firstSafe;
  return minor > safeMinor || (minor === safeMinor && patch >= safePatch);
};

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
        // Fall back to the hooks worker if in-thread hooks cannot be registered here
        // (nodejs/node#62786)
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
  await registerTypescriptLoader();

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
    if (!statSync(resolvedPath).isFile()) {
      return;
    }
    // exsolve always returns the real path. With --preserve-symlinks, Node keeps a symlinked file
    // at the link's own path, so bare imports in it (e.g. in main.ts) resolve from the project.
    if (isPreservingSymlinks() && (isAbsolute(specifier) || specifier.startsWith('.'))) {
      const base = parent?.startsWith('file:') ? fileURLToPath(parent) : (parent ?? process.cwd());
      const baseDir = statSync(base, { throwIfNoEntry: false })?.isFile() ? dirname(base) : base;
      const real = realpathSync(resolvedPath);
      const link = ['', ...extensions]
        .map((extension) => resolve(baseDir, specifier + extension))
        .find((candidate) => existsSync(candidate) && realpathSync(candidate) === real);
      if (link) {
        return link;
      }
    }
    return resolvedPath;
  } catch (e: any) {}
};
