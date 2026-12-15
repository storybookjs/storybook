import { existsSync } from 'node:fs';
import { mkdir, readdir, rm } from 'node:fs/promises';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type JsPackageManager,
  JsPackageManagerFactory,
  PackageManagerName,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { sync as spawnSync } from 'cross-spawn';
import { vol } from 'memfs';
import { join, resolve } from 'pathe';

import { sandbox } from './sandbox.ts';

const LATEST = '11.0.0';
const NEXT = '11.1.0-alpha.0';
const LONG_INIT_TIME =
  'The creation of the sandbox will take longer, because we will need to run init.';

const mockedVersions = vi.hoisted(() => ({ storybook: '' }));
const initiate = vi.hoisted(() => vi.fn());

vi.mock(import('storybook/internal/common'), async (importOriginal) => ({
  ...(await importOriginal()),
  versions: mockedVersions as never,
}));
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('node:fs', { spy: true });
vi.mock('node:fs/promises', { spy: true });
vi.mock('cross-spawn', () => ({ sync: vi.fn() }));
vi.mock('create-storybook', () => ({ initiate }));

beforeEach(async () => {
  vol.reset();
  const memfs = await vi.importActual<typeof import('memfs')>('memfs');
  vi.mocked(existsSync).mockImplementation(memfs.fs.existsSync);
  vi.mocked(mkdir).mockImplementation(memfs.fs.promises.mkdir as unknown as typeof mkdir);
  vi.mocked(readdir).mockImplementation(memfs.fs.promises.readdir as unknown as typeof readdir);
  vi.mocked(rm).mockImplementation(memfs.fs.promises.rm as unknown as typeof rm);

  vi.spyOn(JsPackageManagerFactory, 'getPackageManager').mockReturnValue({
    latestVersion: async (packageName: string) =>
      packageName === 'storybook@next' ? NEXT : LATEST,
  } as unknown as JsPackageManager);
  vi.mocked(spawnSync).mockImplementation(((_command: string, args: string[]) => {
    vol.writeFileSync(join(args[2], 'package.json'), '{}');
  }) as unknown as typeof spawnSync);
  vi.spyOn(process, 'chdir').mockImplementation(() => {});
  vi.mocked(logger.log).mockImplementation(() => {});
  vi.mocked(logger.logBox).mockImplementation(() => {});
});

const createSandbox = async ({ cliVersion, init }: { cliVersion: string; init: boolean }) => {
  mockedVersions.storybook = cliVersion;
  await sandbox({
    filterValue: 'react-vite/default-ts',
    output: resolve('/sandbox'),
    init,
    packageManager: PackageManagerName.NPM,
  });
  const [, gitPath] = vi.mocked(spawnSync).mock.calls[0][1] as string[];
  return {
    welcome: vi.mocked(logger.logBox).mock.calls[0][0],
    downloadType: gitPath.split('/').at(-1),
    ranInit: initiate.mock.calls.length > 0,
  };
};

describe('sandbox', () => {
  it.each([
    { cli: 'the newest prerelease', cliVersion: NEXT, downloadType: 'after-storybook' },
    { cli: 'the latest release', cliVersion: LATEST, downloadType: 'after-storybook' },
  ])('downloads an initialized sandbox from $cli without announcing init', async (example) => {
    const result = await createSandbox({ cliVersion: example.cliVersion, init: true });

    expect(result).toMatchObject({ downloadType: example.downloadType, ranInit: false });
    expect(result.welcome).not.toContain(LONG_INIT_TIME);
  });

  it.each([
    { cli: 'an outdated prerelease', cliVersion: '11.0.0-beta.3' },
    { cli: 'an outdated release', cliVersion: '10.3.0' },
  ])('runs init from $cli and announces the longer creation time', async ({ cliVersion }) => {
    const result = await createSandbox({ cliVersion, init: true });

    expect(result).toMatchObject({ downloadType: 'before-storybook', ranInit: true });
    expect(result.welcome).toContain(LONG_INIT_TIME);
  });

  it.each([
    { cli: 'the newest prerelease', cliVersion: NEXT },
    { cli: 'an outdated release', cliVersion: '10.3.0' },
  ])('skips init with --no-init from $cli without announcing it', async ({ cliVersion }) => {
    const result = await createSandbox({ cliVersion, init: false });

    expect(result).toMatchObject({ downloadType: 'before-storybook', ranInit: false });
    expect(result.welcome).not.toContain(LONG_INIT_TIME);
  });
});
