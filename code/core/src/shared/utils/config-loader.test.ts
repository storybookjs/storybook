import { fileURLToPath } from 'node:url';

import { NativeConfigLoaderError } from 'storybook/internal/server-errors';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { CONFIG_LOADER_ENV, explainNativeLoadError, nativeLoaderHint } from './config-loader.ts';

describe('explainNativeLoadError', () => {
  // Codes, messages and stacks as Node.js 22.22 and 26.14 produce them.
  const nodeError = (
    ErrorClass: typeof Error,
    message: string,
    { code, stack }: { code?: string; stack?: string } = {}
  ) => Object.assign(new ErrorClass(message), { code }, stack ? { stack } : {});
  // module.ts exists next to this test, so `module` and `module.js` are paths the default loader finds.
  const here = fileURLToPath(new URL('.', import.meta.url));
  const notFound = (missing: string) =>
    nodeError(Error, `Cannot find module '${here}${missing}' imported from ${here}main.ts`, {
      code: 'ERR_MODULE_NOT_FOUND',
    });

  it.each([
    [
      'TypeScript that needs a transform',
      nodeError(SyntaxError, 'TypeScript enum is not supported in strip-only mode', {
        code: 'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX',
      }),
      '`enum`',
    ],
    [
      'TypeScript in node_modules',
      nodeError(Error, 'Stripping types is currently unsupported for files under node_modules', {
        code: 'ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING',
      }),
      'node_modules',
    ],
    [
      'a .tsx file',
      nodeError(TypeError, 'Unknown file extension ".tsx" for /p/.storybook/button.tsx', {
        code: 'ERR_UNKNOWN_FILE_EXTENSION',
      }),
      'Node.js cannot run `.tsx` files natively',
    ],
    ['a relative import without its extension', notFound('module'), '`./utils.ts`'],
    ['a relative import of `.js` for a `.ts` file', notFound('module.js'), '`./utils.ts`'],
    [
      'an import of a type without `import type`',
      nodeError(
        SyntaxError,
        "The requested module './types.ts' does not provide an export named 'Config'",
        {
          stack:
            "file:///p/.storybook/main.ts:1\nimport { Config } from './types.ts';\n         ^\nSyntaxError: The requested module './types.ts' does not provide an export named 'Config'",
        }
      ),
      'If `Config` is only a type, import it with `import type`',
    ],
    [
      'an import of a type, loaded with skipCache',
      nodeError(
        SyntaxError,
        "The requested module './types.ts' does not provide an export named 'Config'",
        {
          stack: 'file:///p/.storybook/main.ts?1733000000000:1\nSyntaxError: The requested module',
        }
      ),
      '`import type`',
    ],
    [
      'ESM syntax in a package with `"type": "commonjs"`',
      nodeError(SyntaxError, 'Cannot use import statement outside a module', {
        stack:
          "/p/.storybook/main.ts:1\nimport { join } from 'node:path';\n^^^^^^\n\nSyntaxError: Cannot use import statement outside a module",
      }),
      '`"type": "commonjs"`',
    ],
  ])('explains %s', async (_limit, error, explanation) => {
    expect(explainNativeLoadError(error)?.reason).toContain(explanation);
  });

  it.each([
    [
      'a package that is not installed',
      nodeError(Error, "Cannot find package 'missing' imported from /p/.storybook/main.ts", {
        code: 'ERR_MODULE_NOT_FOUND',
      }),
    ],
    [
      'a missing export imported by a JavaScript file',
      nodeError(SyntaxError, "The requested module './a.js' does not provide an export named 'b'", {
        stack: "file:///p/.storybook/main.js:1\nSyntaxError: The requested module './a.js'",
      }),
    ],
    ['a typo in a path with its extension', notFound('modul.ts')],
    [
      'a `.jsx` file, which the default loader does not transform either',
      nodeError(TypeError, 'Unknown file extension ".jsx" for /p/.storybook/button.jsx', {
        code: 'ERR_UNKNOWN_FILE_EXTENSION',
      }),
    ],
    [
      'an import of a file type that the default loader does not handle either',
      nodeError(TypeError, 'Unknown file extension ".css" for /p/.storybook/style.css', {
        code: 'ERR_UNKNOWN_FILE_EXTENSION',
      }),
    ],
    // Extensions the default loader does not map either, such as `.mjsx` and `.cjsx`.
    ['a missing `.mjsx` file', notFound('module.mjsx')],
    ['a missing `.cjsx` file', notFound('module.cjsx')],
    [
      'a package subpath without an extension',
      nodeError(
        Error,
        "Cannot find module '/p/node_modules/pkg/merge' imported from /p/.storybook/main.ts",
        { code: 'ERR_MODULE_NOT_FOUND' }
      ),
    ],
    ['an error the config throws', new Error('Something went wrong')],
  ])('leaves %s alone', async (_case, error) => {
    expect(explainNativeLoadError(error)).toBeUndefined();
  });
});

describe('explainNativeLoadError certainty', () => {
  it('only guesses for a missing export, which a misspelled value import also causes', () => {
    const error = Object.assign(
      new SyntaxError(
        "The requested module './types.ts' does not provide an export named 'Config'"
      ),
      { stack: 'file:///p/.storybook/main.ts:1\nSyntaxError: The requested module' }
    );

    expect(explainNativeLoadError(error)?.certain).toBe(false);
  });
});

describe('nativeLoaderHint', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('names the way back after a raw failure under the native loader', () => {
    vi.stubEnv(CONFIG_LOADER_ENV, 'native');

    expect(nativeLoaderHint('Error: Unhandled rejection in the test runner process')).toBe(
      `This command ran with \`--config-loader native\`. If the failure comes from loading a file of your Storybook config, run it again without that flag (or \`${CONFIG_LOADER_ENV}=native\`).`
    );
  });

  it.each([true, false])(
    'adds nothing to the native loader error (certain: %s), which names the way back itself',
    (certain) => {
      vi.stubEnv(CONFIG_LOADER_ENV, 'native');
      const error = new NativeConfigLoaderError({
        reason: 'Node.js cannot run `.tsx` files natively.',
        certain,
        env: CONFIG_LOADER_ENV,
      });

      expect(nativeLoaderHint(String(error))).toBeUndefined();
    }
  );

  it('stays out of the default loader', () => {
    vi.stubEnv(CONFIG_LOADER_ENV, 'transform');

    expect(nativeLoaderHint('Error: boom')).toBeUndefined();
  });
});
