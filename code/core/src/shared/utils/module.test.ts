import nodeModule from 'node:module';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { CONFIG_LOADER_ENV } from './config-loader.ts';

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
    vi.stubEnv(CONFIG_LOADER_ENV, 'native');
    const hooks = stubHookRegistration(false);
    const { importModule } = await importFreshModule();

    expect(await importModule(self)).toBeDefined();
    expect(hooks.attempts()).toBe(0);
  });

  it('rejects an unknown loader with the valid ones', async () => {
    vi.stubEnv(CONFIG_LOADER_ENV, 'esbuild');
    const { importModule } = await importFreshModule();

    await expect(importModule(self)).rejects.toThrow(
      `${CONFIG_LOADER_ENV} is "esbuild". Use one of: transform, native.`
    );
  });

  it('names the Node.js version it needs when Node.js cannot strip types', async () => {
    vi.stubEnv(CONFIG_LOADER_ENV, 'native');
    vi.spyOn(process.features, 'typescript', 'get').mockReturnValue(false);
    const { importModule } = await importFreshModule();

    await expect(importModule(self)).rejects.toThrow('needs Node.js 22.18 or later');
  });
});

describe('usesRegisterHooks', () => {
  it.each([
    ['22.12.0', false],
    ['22.22.2', false],
    ['22.22.3', true],
    ['22.22.3-rc.1', true],
    ['24.11.1-pre', true],
    ['22.23.0', true],
    ['23.11.1', false],
    ['24.11.0', false],
    ['24.11.1', true],
    ['24.12.0', true],
    ['25.0.0', false],
    ['25.1.0', true],
    ['26.0.0', true],
    ['26.0.0-pre', true],
    ['27.1.0', true],
  ])('on Node.js %s returns %s', async (nodeVersion, expected) => {
    const { usesRegisterHooks } = await importFreshModule();

    expect(usesRegisterHooks(nodeVersion)).toBe(expected);
  });
});
