import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONFIG_LOADER_ENV } from '../../shared/utils/config-loader.ts';
import { loadsAsModules, stripsTypesQuietly, withNativeProbe } from './native-probe.ts';

vi.mock('node:child_process', () => ({ spawnSync: vi.fn(() => ({ status: 0 })) }));

// A config dir in a package of each `type`, as `.storybook` sits next to `package.json`.
const root = mkdtempSync(join(tmpdir(), 'native-probe-'));
const configDirIn = (type?: string, name = type ?? 'none') => {
  const dir = join(root, name);
  mkdirSync(join(dir, '.storybook'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify(type ? { type } : {}));
  return join(dir, '.storybook');
};
const moduleConfigDir = configDirIn('module');

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('loadsAsModules', () => {
  it.each([
    ['module', true],
    ['commonjs', false],
    [undefined, false],
  ])('with "type": %s returns %s', (type, expected) => {
    expect(loadsAsModules(configDirIn(type))).toBe(expected);
  });

  it('reads the nearest package.json, as Node.js does', () => {
    const nested = join(moduleConfigDir, 'nested');
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(nested, 'package.json'), '{}');

    expect(loadsAsModules(nested)).toBe(false);
  });

  it('accepts a main.mts, which Node.js loads as a module in any package', () => {
    const configDir = configDirIn('commonjs', 'mts');
    writeFileSync(join(configDir, 'main.mts'), 'export default {};');

    expect(loadsAsModules(configDir)).toBe(true);
  });

  it('treats an unreadable package.json as not a module package', () => {
    const configDir = configDirIn(undefined, 'broken');
    writeFileSync(join(configDir, '..', 'package.json'), '{ not json');

    expect(loadsAsModules(configDir)).toBe(false);
  });
});

describe('stripsTypesQuietly', () => {
  // Checked by importing a `.ts` file on each version: 23.11 and 24.0 print an ExperimentalWarning.
  it.each([
    ['22.17.1', false],
    ['22.18.0', true],
    ['23.11.1', false],
    ['24.9.0', false],
    ['24.10.0', true],
    ['25.0.0', true],
    ['26.14.0', true],
  ])('on Node.js %s returns %s', (version, expected) => {
    expect(stripsTypesQuietly(version)).toBe(expected);
  });
});

describe('withNativeProbe', () => {
  const quietNode = stripsTypesQuietly(process.versions.node) && !!process.features.typescript;

  beforeEach(() => {
    vi.stubEnv(CONFIG_LOADER_ENV, '');
    vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.mocked(spawnSync).mockClear();
  });

  it.runIf(quietNode)('loads natively when nothing chose a loader', async () => {
    const load = vi.fn(async () => process.env[CONFIG_LOADER_ENV]);

    expect(await withNativeProbe(moduleConfigDir, load)).toBe('native');
    expect(spawnSync).not.toHaveBeenCalled();
  });

  it.each(['transform', 'native'])('keeps an explicit %s', async (loader) => {
    vi.stubEnv(CONFIG_LOADER_ENV, loader);
    const load = vi.fn(async () => process.env[CONFIG_LOADER_ENV]);

    expect(await withNativeProbe(moduleConfigDir, load)).toBe(loader);
    expect(spawnSync).not.toHaveBeenCalled();
  });

  it.runIf(quietNode)(
    'runs the command again when a loaded file is in a package without a type',
    async () => {
      await withNativeProbe(moduleConfigDir, async () => {
        process.emitWarning('Module type is not specified', {
          code: 'MODULE_TYPELESS_PACKAGE_JSON',
        });
        return 'loaded';
      });

      expect(spawnSync).toHaveBeenCalledTimes(1);
    }
  );

  it('lets an explicit loader fail without running the command again', async () => {
    vi.stubEnv(CONFIG_LOADER_ENV, 'native');

    await expect(
      withNativeProbe(moduleConfigDir, async () => {
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');
    expect(spawnSync).not.toHaveBeenCalled();
  });

  it.each(['commonjs', undefined])(
    'does not try native in a package with "type": %s, where Node.js warns or fails',
    async (type) => {
      const load = vi.fn(async () => process.env[CONFIG_LOADER_ENV]);

      expect(await withNativeProbe(configDirIn(type), load)).toBe('');
    }
  );

  it('does not try native on a Node.js that cannot strip types', async () => {
    vi.spyOn(process.features, 'typescript', 'get').mockReturnValue(false);
    const load = vi.fn(async () => process.env[CONFIG_LOADER_ENV]);

    expect(await withNativeProbe(moduleConfigDir, load)).toBe('');
  });

  it.runIf(quietNode)(
    'runs the command again with the default loader when the native load fails',
    async () => {
      vi.mocked(spawnSync).mockReturnValueOnce({ status: 3 } as ReturnType<typeof spawnSync>);

      await withNativeProbe(moduleConfigDir, async () => {
        throw new Error('TypeScript enum is not supported in strip-only mode');
      });

      expect(spawnSync).toHaveBeenCalledWith(
        process.execPath,
        [...process.execArgv, ...process.argv.slice(1)],
        expect.objectContaining({
          stdio: 'inherit',
          env: expect.objectContaining({ [CONFIG_LOADER_ENV]: 'transform' }),
        })
      );
      expect(process.exit).toHaveBeenCalledWith(3);
    }
  );
});
