import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { beforeEach, describe, expect, it, vi } from 'vitest';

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

  it('returns the copy installed in the project without a download', async () => {
    const installed = join(process.cwd(), 'node_modules', '@storybook', 'angular');
    vi.mocked(resolvePackageDir).mockReturnValue(installed);

    await expect(
      getRendererDir(
        packageManager as unknown as JsPackageManager,
        SupportedFramework.ANGULAR,
        undefined
      )
    ).resolves.toBe(installed);

    expect(resolvePackageDir).toHaveBeenCalledWith(
      '@storybook/angular',
      pathToFileURL(join(process.cwd(), 'package.json')).href
    );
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
