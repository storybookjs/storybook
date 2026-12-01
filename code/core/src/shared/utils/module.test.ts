import nodeModule from 'node:module';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

// vitest-setup.ts globally mocks shared/utils/module.ts; these tests need the real implementation.
vi.unmock('./module.ts');

const importFreshModule = async () => {
  vi.resetModules();
  return import('./module.ts');
};

const stubHookRegistration = (refuses: boolean) => {
  const register = vi.spyOn(nodeModule, 'register').mockImplementation(() => {
    if (refuses) {
      throw new Error('module.register() is not supported in Jest');
    }
  });
  const registerHooks =
    'registerHooks' in nodeModule
      ? vi.spyOn(nodeModule, 'registerHooks').mockImplementation(() => {
          if (refuses) {
            throw new Error('module.registerHooks() is not supported in Jest');
          }
          return { deregister: () => {} };
        })
      : undefined;

  return {
    // All hook registration attempts across both APIs.
    attempts: () => register.mock.calls.length + (registerHooks?.mock.calls.length ?? 0),
    // register() attempts only — pins that a refused registration is never retried.
    registerCalls: () => register.mock.calls.length,
  };
};

describe('importModule', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('still imports the module when the runtime forbids module hook registration', async () => {
    const hooks = stubHookRegistration(true);
    const { importModule } = await importFreshModule();

    const mod = await importModule(new URL('./module.ts', import.meta.url).href);
    // The refusal is cached: a runtime that refuses once is not retried on the next import.
    await importModule(new URL('./module.ts', import.meta.url).href);

    expect(mod).toBeDefined();
    expect(hooks.registerCalls()).toBe(1);
  });

  it.each([
    ['when the runtime allows them', false],
    ['when JEST_WORKER_ID is inherited from the parent environment', true],
  ])(
    'registers the TypeScript loader hooks exactly once %s',
    async (_condition, stubInheritedEnvironment) => {
      if (stubInheritedEnvironment) {
        vi.stubEnv('JEST_WORKER_ID', '1');
      }
      const hooks = stubHookRegistration(false);
      const { importModule } = await importFreshModule();

      const mod = await importModule(new URL('./module.ts', import.meta.url).href);
      // Calling twice is what makes the toBe(1) below prove memoization.
      await importModule(new URL('./module.ts', import.meta.url).href);

      expect(hooks.attempts()).toBe(1);
      expect(mod).toBeDefined();
    }
  );
});

describe('the native config loader', () => {
  const self = new URL('./module.ts', import.meta.url).href;

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('imports without registering the TypeScript loader hooks', async () => {
    vi.stubEnv('STORYBOOK_CONFIG_LOADER', 'native');
    const hooks = stubHookRegistration(false);
    const { importModule } = await importFreshModule();

    expect(await importModule(self)).toBeDefined();
    expect(hooks.attempts()).toBe(0);
  });

  it('rejects an unknown loader with the valid ones', async () => {
    vi.stubEnv('STORYBOOK_CONFIG_LOADER', 'esbuild');
    const { importModule } = await importFreshModule();

    await expect(importModule(self)).rejects.toThrow(
      'STORYBOOK_CONFIG_LOADER is "esbuild". Use one of: transform, native.'
    );
  });

  it('names the Node.js version it needs when Node.js cannot strip types', async () => {
    vi.stubEnv('STORYBOOK_CONFIG_LOADER', 'native');
    vi.spyOn(process.features, 'typescript', 'get').mockReturnValue(false);
    const { importModule } = await importFreshModule();

    await expect(importModule(self)).rejects.toThrow('needs Node.js 22.18 or later');
  });
});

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
      '`.tsx`',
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
      'ESM syntax in a package that is not `"type": "module"`',
      nodeError(SyntaxError, 'Cannot use import statement outside a module', {
        stack:
          "/p/.storybook/main.ts:1\nimport { join } from 'node:path';\n^^^^^^\n\nSyntaxError: Cannot use import statement outside a module",
      }),
      '`"type": "module"`',
    ],
  ])('explains %s', async (_limit, error, explanation) => {
    const { explainNativeLoadError } = await importFreshModule();

    expect(explainNativeLoadError(error)).toContain(explanation);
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
    const { explainNativeLoadError } = await importFreshModule();

    expect(explainNativeLoadError(error)).toBeUndefined();
  });
});

describe('usesRegisterHooks', () => {
  it.each([
    ['25.9.0', false],
    ['26.0.0', true],
    ['26.0.0-pre', true],
    ['27.1.0', true],
  ])('on Node.js %s returns %s', async (nodeVersion, expected) => {
    const { usesRegisterHooks } = await importFreshModule();

    expect(usesRegisterHooks(nodeVersion)).toBe(expected);
  });
});
