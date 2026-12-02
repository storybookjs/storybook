import {
  type JsPackageManager,
  frameworkPackages,
  getPackageDetails,
  versions,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { gt, major, prerelease } from 'semver';

/**
 * Packages that `storybook init` installs but that are versioned and released outside this
 * monorepo. They are installed by dist-tag rather than by the CLI version, chosen by
 * `resolveCommunityFrameworkRelease`.
 *
 * The framework packages are derived from `frameworkPackages`, so a community framework only needs
 * to be registered there. Packages installed in place of a framework package are listed explicitly.
 *
 * On a stable Storybook, the dist-tag rule assumes that a package whose `next` major equals the
 * Storybook major versions in lockstep with Storybook (Solid and Nuxt do). If an independently
 * versioned package ever matches by accident, it needs explicit per-package metadata instead.
 */
export const COMMUNITY_FRAMEWORK_PACKAGES: readonly string[] = [
  ...Object.keys(frameworkPackages).filter((packageName) => !(packageName in versions)),
  // The Nuxt generator installs the Nuxt module, which depends on `@storybook-vue/nuxt`.
  '@nuxtjs/storybook',
];

export function isCommunityFrameworkPackage(packageName: string): boolean {
  return COMMUNITY_FRAMEWORK_PACKAGES.includes(packageName);
}

export interface CommunityFrameworkRelease {
  tag: 'next' | 'latest';
  /** The version the tag points to, or `null` when it was not looked up or the lookup failed. */
  version: string | null;
}

/**
 * Picks the dist-tag to install a community framework package from, for the given Storybook
 * version.
 *
 * A stable Storybook installs `latest`, unless `next` is on the Storybook major and `latest` is
 * still on an older one: a framework that versions with Storybook has then not yet promoted its
 * build for this major.
 *
 * A Storybook prerelease (alpha, beta, rc) installs `next` when the package publishes that tag and
 * it points to a newer version than `latest`; otherwise it falls back to `latest`. A `next` tag that
 * is older than `latest` is a leftover from a previous prerelease cycle, not a build for the current
 * one.
 */
export async function resolveCommunityFrameworkRelease(
  packageManager: Pick<JsPackageManager, 'latestVersion'>,
  packageName: string,
  storybookVersion: string
): Promise<CommunityFrameworkRelease> {
  const nextVersion = await packageManager.latestVersion(`${packageName}@next`);
  if (!nextVersion) {
    logger.debug(
      `${packageName} has no next dist-tag for Storybook ${storybookVersion}, installing latest instead`
    );
    return { tag: 'latest', version: null };
  }

  const isStable = !prerelease(storybookVersion);
  const storybookMajor = major(storybookVersion);
  if (isStable && major(nextVersion) !== storybookMajor) {
    return { tag: 'latest', version: null };
  }

  const latestVersion = await packageManager.latestVersion(packageName);

  if (isStable) {
    if (latestVersion && major(latestVersion) < storybookMajor) {
      logger.debug(
        `${packageName}@latest (${latestVersion}) is behind Storybook ${storybookVersion}, installing next (${nextVersion}) instead`
      );
      return { tag: 'next', version: nextVersion };
    }
    return { tag: 'latest', version: latestVersion };
  }

  if (latestVersion && !gt(nextVersion, latestVersion)) {
    logger.debug(
      `${packageName}@next (${nextVersion}) is not newer than latest (${latestVersion}), installing latest instead`
    );
    return { tag: 'latest', version: latestVersion };
  }

  return { tag: 'next', version: nextVersion };
}

/**
 * Returns the install specifier for a package collected by a generator. Community framework
 * packages requested without a version get the dist-tag chosen by
 * `resolveCommunityFrameworkRelease`; every other package is returned unchanged.
 */
export async function communityPackageSpecifier(
  packageManager: Pick<JsPackageManager, 'latestVersion'>,
  pkg: string,
  storybookVersion: string = versions.storybook
): Promise<string> {
  const [packageName, requestedVersion] = getPackageDetails(pkg);
  if (requestedVersion || !isCommunityFrameworkPackage(packageName)) {
    return pkg;
  }

  const { tag } = await resolveCommunityFrameworkRelease(
    packageManager,
    packageName,
    storybookVersion
  );
  return tag === 'latest' ? packageName : `${packageName}@${tag}`;
}

/**
 * Returns the version that the dist-tag rule selects for a community framework package, so files
 * copied from its tarball before installation (the example stories) match the framework init
 * installs. Returns `undefined` for every other package, or when the registry lookup fails.
 */
export async function communityPackageVersion(
  packageManager: Pick<JsPackageManager, 'latestVersion'>,
  packageName: string,
  storybookVersion: string = versions.storybook
): Promise<string | undefined> {
  if (!isCommunityFrameworkPackage(packageName)) {
    return undefined;
  }

  const { version } = await resolveCommunityFrameworkRelease(
    packageManager,
    packageName,
    storybookVersion
  );
  return version ?? (await packageManager.latestVersion(packageName)) ?? undefined;
}
