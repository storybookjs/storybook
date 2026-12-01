import { existsSync } from 'node:fs';

import { relativeImportCandidates, transformedExtensions } from './relative-import-candidates.ts';

/**
 * `--config-loader` only sets this variable, so every process Storybook starts, and every tool that
 * loads the config without the core CLI, makes the same choice. Not `STORYBOOK_CONFIG_LOADER`:
 * addon-vitest, in every version, passes the Vite builder's `configLoader` under that name.
 */
export const CONFIG_LOADER_ENV = 'STORYBOOK_MAIN_CONFIG_LOADER';
export const configLoaders = ['transform', 'native'] as const;
export type ConfigLoader = (typeof configLoaders)[number];

const isConfigLoader = (value: string): value is ConfigLoader =>
  (configLoaders as readonly string[]).includes(value);

/** Shared by the commander option and the custom help of `storybook tools` and `skills`. */
export const CONFIG_LOADER_OPTION = {
  flags: '--config-loader <loader>',
  description: `How to load .storybook/main.ts and what it loads, not the builder's vite.config.ts: "transform" (default) or "native" (Node.js type stripping); sets ${CONFIG_LOADER_ENV}`,
} as const;

/** The loader this process uses. Throws for an unknown value, or `native` on a Node.js without it. */
export async function getConfigLoader(): Promise<ConfigLoader> {
  const value = process.env[CONFIG_LOADER_ENV] || 'transform';
  if (!isConfigLoader(value)) {
    const { InvalidConfigLoaderError } = await import('storybook/internal/server-errors');
    throw new InvalidConfigLoaderError({ value, env: CONFIG_LOADER_ENV, loaders: configLoaders });
  }
  if (value === 'native' && !process.features.typescript) {
    const { NativeConfigLoaderError } = await import('storybook/internal/server-errors');
    throw new NativeConfigLoaderError({
      reason: `Node.js ${process.version} does not strip TypeScript types, or has it turned off. The native config loader needs Node.js 22.18 or later.`,
      certain: true,
      env: CONFIG_LOADER_ENV,
    });
  }
  return value;
}

const typescriptFile = /\.[cm]?tsx?$/;

/**
 * Which limit of Node's type stripping an import error comes from, if it comes from one the
 * default loader handles. `certain` is false when the error can also have another cause.
 */
export function explainNativeLoadError(
  error: unknown
): { reason: string; certain: boolean } | undefined {
  if (!(error instanceof Error)) {
    return undefined;
  }
  switch ((error as NodeJS.ErrnoException).code) {
    case 'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX':
      return {
        reason:
          'Node.js only removes types; it cannot run TypeScript that needs a transform, such as `enum`, `namespace` or constructor parameter properties.',
        certain: true,
      };
    case 'ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING':
      return { reason: 'Node.js does not run TypeScript files from node_modules.', certain: true };
    case 'ERR_UNKNOWN_FILE_EXTENSION': {
      // Only file types the default loader transforms, such as `.tsx`; `.css` or `.jsx` fail there too.
      const extension = error.message.match(/Unknown file extension "(\.[^"]+)"/)?.[1];
      if (extension && (transformedExtensions as readonly string[]).includes(extension)) {
        return { reason: `Node.js cannot run \`${extension}\` files natively.`, certain: true };
      }
      return undefined;
    }
    case 'ERR_MODULE_NOT_FOUND': {
      const [, missingPath, importer] =
        error.message.match(/^Cannot find module '(.+)' imported from (.+)$/m) ?? [];
      if (
        missingPath &&
        typescriptFile.test(importer) &&
        !/[\\/]node_modules[\\/]/.test(missingPath) &&
        // The default loader would have found a file for this path.
        relativeImportCandidates(missingPath).some((candidate) => existsSync(candidate))
      ) {
        return {
          reason:
            'Node.js does not guess file names: a relative import needs the real file and extension, such as `./utils.ts` instead of `./utils` or `./utils.js`.',
          certain: true,
        };
      }
      return undefined;
    }
  }
  // For syntax and linking errors, Node puts the failing file and line first in the stack.
  const failingFile = error.stack?.split('\n')[0].replace(/(\?[^:]*)?:\d+$/, '') ?? '';
  if (!(error instanceof SyntaxError) || !typescriptFile.test(failingFile)) {
    return undefined;
  }
  const missingExport = error.message.match(/does not provide an export named '(.+)'/)?.[1];
  if (missingExport) {
    // Also what a misspelled value import looks like, which fails with the default loader too.
    return {
      reason: `Node.js keeps imports of types. If \`${missingExport}\` is only a type, import it with \`import type\`.`,
      certain: false,
    };
  }
  if (
    /Cannot use import statement outside a module|Unexpected token 'export'/.test(error.message)
  ) {
    return {
      reason:
        'Node.js runs this file as CommonJS, because the nearest package.json has `"type": "commonjs"`. Set it to `"module"`, or rename the file to `.mts`.',
      certain: true,
    };
  }
  return undefined;
}

/**
 * One line to print after a failure under the native loader, naming the way back, unless the
 * failure is the native loader's own error, which already does. It covers what that error cannot
 * see, such as a TypeScript file that `viteFinal` imports only when Vitest starts.
 */
export function nativeLoaderHint(failure: string): string | undefined {
  if (process.env[CONFIG_LOADER_ENV] !== 'native' || failure.includes('native config loader')) {
    return undefined;
  }
  return `This command ran with \`--config-loader native\`. If the failure comes from loading a file of your Storybook config, run it again without that flag (or \`${CONFIG_LOADER_ENV}=native\`).`;
}

/** The error to throw for an import that failed under the native loader. */
export async function toNativeLoadError(error: unknown): Promise<unknown> {
  const explanation = explainNativeLoadError(error);
  if (!explanation) {
    return error;
  }
  const { NativeConfigLoaderError } = await import('storybook/internal/server-errors');
  return new NativeConfigLoaderError({
    ...explanation,
    env: CONFIG_LOADER_ENV,
    error: error as Error,
  });
}
