import type { JsPackageManager } from 'storybook/internal/common';
import { ReactNativeOnDevicePeerMismatchError } from 'storybook/internal/server-errors';

import { major, satisfies, validRange } from 'semver';

export const REACT_NATIVE_ON_DEVICE_PACKAGES = [
  '@storybook/addon-ondevice-controls',
  '@storybook/addon-ondevice-actions',
  '@storybook/react-native',
  '@storybook/react-native-ui-lite',
] as const;

export function onDevicePeerAllowsCli(cliVersion: string, peerRange: string): boolean {
  if (!validRange(peerRange)) {
    return true;
  }
  // Match npm. `11.0.0-alpha.6` does not satisfy `^11.0.0`, and coercing it to `11.0.0`
  // would also accept a higher prerelease floor such as `^11.0.0-alpha.7`.
  return satisfies(cliVersion, peerRange);
}

// The on-device packages release in lockstep, so one version serves all of them. Taking the
// highest for the CLI's major means init does not depend on which release is tagged `latest`.
export async function resolveReactNativeOnDeviceVersion(
  packageManager: JsPackageManager,
  cliVersion: string
): Promise<string> {
  const packageName = '@storybook/react-native';
  const cliMajor = major(cliVersion);
  const range = `^${cliMajor}.0.0-0 || ^${cliMajor}.0.0`;

  const version = await packageManager.latestVersion(packageName, range);
  if (!version) {
    throw new Error(
      `Could not find a ${packageName} release matching \`${range}\`. Check your registry connection, or that a release exists for Storybook ${cliMajor}.`
    );
  }

  // A failed peer lookup skips the check and leaves the outcome to the install itself.
  const storybookPeer = (await packageManager.getPublishedPeerDependencies(packageName, version))
    ?.storybook;
  if (storybookPeer && !onDevicePeerAllowsCli(cliVersion, storybookPeer)) {
    throw new ReactNativeOnDevicePeerMismatchError({
      cliVersion,
      mismatches: [{ packageName, version, storybookPeer }],
    });
  }

  return version;
}
