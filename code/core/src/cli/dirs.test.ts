import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { type JsPackageManager, temporaryDirectory } from 'storybook/internal/common';
import { SupportedFramework, SupportedRenderer } from 'storybook/internal/types';

import { resolvePackageDir } from '../shared/utils/module.ts';
import { getRendererDir, getTemplatePackageName } from './dirs.ts';

vi.mock('storybook/internal/common', { spy: true });
vi.mock('../shared/utils/module.ts', { spy: true });

describe('getRendererDir', () => {
  const packageManager = {
    latestVersion: vi.fn<JsPackageManager['latestVersion']>(),
    getRegistryURL: vi.fn<JsPackageManager['getRegistryURL']>(),
  };
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.mocked(temporaryDirectory).mockResolvedValue('/virtual/tmp');
    // `@storybook/react-native` does not export `./package.json`, so it never resolves locally.
    vi.mocked(resolvePackageDir).mockImplementation(() => {
      throw new Error('ERR_PACKAGE_PATH_NOT_EXPORTED');
    });
    packageManager.latestVersion.mockResolvedValue('10.7.3');
    packageManager.getRegistryURL.mockResolvedValue('https://registry.npmjs.org/');
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('returns the copy installed in the project without a download', async () => {
    const projectDir = await realpath(await mkdtemp(join(tmpdir(), 'get-renderer-dir-')));
    onTestFinished(() => rm(projectDir, { recursive: true, force: true }));
    const installed = join(projectDir, 'node_modules', '@storybook', 'angular');
    await mkdir(installed, { recursive: true });
    await writeFile(join(installed, 'package.json'), '{}');
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir);

    // Vitest has no `import.meta.resolve`. Without the stand-in that `importMetaResolve` returns
    // when it sees `VITEST`, the lookup goes on to its `createRequire` fallback, which is real.
    vi.stubEnv('VITEST', '');
    const actual = await vi.importActual<typeof import('../shared/utils/module.ts')>(
      '../shared/utils/module.ts'
    );
    vi.mocked(resolvePackageDir).mockImplementation(actual.resolvePackageDir);

    await expect(
      getRendererDir(
        packageManager as unknown as JsPackageManager,
        SupportedFramework.ANGULAR,
        undefined
      )
    ).resolves.toBe(installed);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('downloads the requested version instead of the latest release', async () => {
    await expect(
      getRendererDir(
        packageManager as unknown as JsPackageManager,
        SupportedRenderer.REACT_NATIVE,
        '11.0.0-next.5'
      )
    ).rejects.toThrow();

    expect(packageManager.latestVersion).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://registry.npmjs.org/@storybook/react-native/-/react-native-11.0.0-next.5.tgz'
    );
  });
});

describe('getTemplatePackageName', () => {
  it('returns the package that holds the example stories', () => {
    expect(getTemplatePackageName(SupportedFramework.SOLID)).toBe('storybook-solidjs-vite');
    expect(getTemplatePackageName(SupportedRenderer.REACT)).toBe('@storybook/react');
  });
});
