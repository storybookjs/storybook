import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import nodeModule from 'node:module';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { safeResolveModule } from './module.ts';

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

describe('safeResolveModule', () => {
  let root: string;
  let configDir: string;
  let linkedDir: string;

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'sb-symlink-')));
    configDir = join(root, 'project', '.storybook');
    linkedDir = join(root, 'linked');
    mkdirSync(join(root, 'source'), { recursive: true });
    mkdirSync(configDir, { recursive: true });
    writeFileSync(join(root, 'source', 'main.ts'), 'export default {};');
    // A symlinked file, as Bazel or Nix create for main.ts
    symlinkSync(join(root, 'source', 'main.ts'), join(configDir, 'main.ts'));
    // A symlinked directory that holds a real file
    symlinkSync(join(root, 'source'), linkedDir, 'dir');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const stubPreserveSymlinks = (value: string) => {
    vi.stubEnv('NODE_OPTIONS', '');
    vi.stubEnv('NODE_PRESERVE_SYMLINKS', value);
  };

  it('returns the real path of a symlinked file by default', () => {
    stubPreserveSymlinks('');
    expect(safeResolveModule({ specifier: join(configDir, 'main.ts'), parent: configDir })).toBe(
      join(root, 'source', 'main.ts')
    );
  });

  it('returns the real path of a file in a symlinked directory by default', () => {
    stubPreserveSymlinks('');
    expect(safeResolveModule({ specifier: join(linkedDir, 'main.ts'), parent: linkedDir })).toBe(
      join(root, 'source', 'main.ts')
    );
  });

  it('keeps the symlink path when Node preserves symlinks', () => {
    stubPreserveSymlinks('1');
    expect(safeResolveModule({ specifier: join(configDir, 'main.ts'), parent: configDir })).toBe(
      join(configDir, 'main.ts')
    );
    expect(safeResolveModule({ specifier: './main', parent: configDir, extensions: ['.ts'] })).toBe(
      join(configDir, 'main.ts')
    );
    expect(safeResolveModule({ specifier: join(linkedDir, 'main.ts'), parent: linkedDir })).toBe(
      join(linkedDir, 'main.ts')
    );
  });
});
