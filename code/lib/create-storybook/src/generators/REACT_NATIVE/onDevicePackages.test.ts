import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';
import { ReactNativeOnDevicePeerMismatchError } from 'storybook/internal/server-errors';

import { onDevicePeerAllowsCli, resolveReactNativeOnDeviceVersion } from './onDevicePackages.ts';

describe('onDevicePeerAllowsCli', () => {
  it('rejects a Storybook 10 peer for a Storybook 11 prerelease', () => {
    expect(onDevicePeerAllowsCli('11.0.0-alpha.6', '^10.5.4')).toBe(false);
  });

  it('rejects a stable or higher prerelease floor that npm would reject', () => {
    expect(onDevicePeerAllowsCli('11.0.0-alpha.6', '^11.0.0')).toBe(false);
    expect(onDevicePeerAllowsCli('11.0.0-alpha.6', '^11.0.0-alpha.7')).toBe(false);
  });

  it('accepts a prerelease range that includes the CLI, and a stable CLI against a stable range', () => {
    expect(onDevicePeerAllowsCli('11.0.0-alpha.6', '>=11.0.0-0')).toBe(true);
    expect(onDevicePeerAllowsCli('11.0.0', '^11.0.0')).toBe(true);
  });
});

describe('resolveReactNativeOnDeviceVersion', () => {
  const packageManager = {
    latestVersion: vi.fn<JsPackageManager['latestVersion']>(),
    getPublishedPeerDependencies: vi.fn<JsPackageManager['getPublishedPeerDependencies']>(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    packageManager.latestVersion.mockResolvedValue('11.0.0-next.5');
    packageManager.getPublishedPeerDependencies.mockResolvedValue({ storybook: '^11.0.0-beta.1' });
  });

  const resolve = () =>
    resolveReactNativeOnDeviceVersion(packageManager as unknown as JsPackageManager, '11.0.0-rc.2');

  it('resolves the highest release within the CLI major', async () => {
    await expect(resolve()).resolves.toBe('11.0.0-next.5');
    expect(packageManager.latestVersion).toHaveBeenCalledWith(
      '@storybook/react-native',
      '^11.0.0-0 || ^11.0.0'
    );
  });

  it('throws when no release can be resolved', async () => {
    packageManager.latestVersion.mockResolvedValue(null);

    await expect(resolve()).rejects.toThrow('^11.0.0-0 || ^11.0.0');
    expect(packageManager.getPublishedPeerDependencies).not.toHaveBeenCalled();
  });

  it('throws a categorized error when the release peers another Storybook', async () => {
    packageManager.getPublishedPeerDependencies.mockResolvedValue({ storybook: '^10.5.4' });

    const error = await resolve().catch((err) => err);

    expect(error).toBeInstanceOf(ReactNativeOnDevicePeerMismatchError);
    expect(error.message).toContain(
      '@storybook/react-native@11.0.0-next.5 peers storybook@^10.5.4'
    );
  });

  it('skips the peer check when the peer lookup fails', async () => {
    packageManager.getPublishedPeerDependencies.mockResolvedValue(null);

    await expect(resolve()).resolves.toBe('11.0.0-next.5');
  });
});
