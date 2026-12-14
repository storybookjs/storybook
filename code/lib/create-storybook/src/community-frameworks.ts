import {
  type JsPackageManager,
  frameworkPackages,
  getPackageDetails,
  versions,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import {
  isGreaterThan as gt,
  getMajor as major,
  isPrerelease as prerelease,
  normalize as valid,
} from 'verkit';

/**
 * Packages that `storybook init` installs but that are versioned and released outside this
 * monorepo. They are installed by dist-tag or version range rather than by the CLI version, chosen
 * by `resolveCommunityFrameworkRelease`.
 *
 * The framework packages are derived from `frameworkPackages`, so a community framework only needs
 * to be registered there. Packages installed in place of a framework package are listed explicitly.
 *
 * On a stable Storybook, the rule assumes that a package with releases on the Storybook major
 * versions in lockstep with Storybook (Solid and Nuxt do). If an independently versioned package
 * ever matches by accident, it needs explicit per-package metadata instead.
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
  /** What init installs: the bare package name (`latest`), `name@next`, or `name@^version`. */
  specifier: string;
  /** The version the specifier resolves to, or `null` when it was not looked up or the lookup failed. */
  version: string | null;
}

type RegistryLookup = Pick<JsPackageManager, 'latestVersion'>;

const lookUpVersion = async (
  packageManager: RegistryLookup,
  packageName: string,
  constraint?: string
) => valid((await packageManager.latestVersion(packageName, constraint)) ?? '');

/**
 * Picks the release of a community framework package to install for the given Storybook version.
 *
 * A stable Storybook installs `latest`, unless `latest` is on an older major than Storybook. It then
 * installs the highest release on the Storybook major, pinned to that major (`^11.0.0-next.3`), so a
 * framework that versions with Storybook works before it promotes that build to `latest`.
 *
 * A Storybook prerelease (alpha, beta, rc) installs `next` when the package publishes that tag and
 * it points to a newer version than `latest`; otherwise it falls back to `latest`. A `next` tag that
 * is older than `latest` is a leftover from a previous prerelease cycle, not a build for the current
 * one.
 */
export async function resolveCommunityFrameworkRelease(
  packageManager: RegistryLookup,
  packageName: string,
  storybookVersion: string
): Promise<CommunityFrameworkRelease> {
  const latestRelease = { specifier: packageName, version: null };

  if (!prerelease(storybookVersion)) {
    const latestVersion = await lookUpVersion(packageManager, packageName);
    const storybookMajor = major(storybookVersion);
    if (!latestVersion || major(latestVersion) >= storybookMajor) {
      return { ...latestRelease, version: latestVersion };
    }

    const majorVersion = await lookUpVersion(
      packageManager,
      packageName,
      `^${storybookMajor}.0.0-0`
    );
    if (!majorVersion) {
      return { ...latestRelease, version: latestVersion };
    }

    logger.debug(
      `${packageName}@latest (${latestVersion}) is behind Storybook ${storybookVersion}, installing ${majorVersion} instead`
    );
    return { specifier: `${packageName}@^${majorVersion}`, version: majorVersion };
  }

  const nextVersion = await lookUpVersion(packageManager, `${packageName}@next`);
  if (!nextVersion) {
    logger.debug(
      `${packageName} has no next dist-tag for Storybook ${storybookVersion}, installing latest instead`
    );
    return latestRelease;
  }

  const latestVersion = await lookUpVersion(packageManager, packageName);
  if (latestVersion && !gt(nextVersion, latestVersion)) {
    logger.debug(
      `${packageName}@next (${nextVersion}) is not newer than latest (${latestVersion}), installing latest instead`
    );
    return { ...latestRelease, version: latestVersion };
  }

  return { specifier: `${packageName}@next`, version: nextVersion };
}

/**
 * Resolves community framework releases for one init run. Each package is resolved once, so the
 * package init installs and the example stories it copies from that package's tarball come from
 * the same decision.
 */
export function createCommunityFrameworkResolver(
  packageManager: RegistryLookup,
  storybookVersion: string
) {
  const releases = new Map<string, Promise<CommunityFrameworkRelease>>();
  const release = (packageName: string) => {
    let pending = releases.get(packageName);
    if (!pending) {
      pending = resolveCommunityFrameworkRelease(packageManager, packageName, storybookVersion);
      releases.set(packageName, pending);
    }
    return pending;
  };

  return {
    /**
     * Returns the install specifier for a package collected by a generator. Community framework
     * packages requested without a version get the resolved release; every other package is
     * returned unchanged.
     */
    async specifier(pkg: string): Promise<string> {
      const [packageName, requestedVersion] = getPackageDetails(pkg);
      if (requestedVersion || !isCommunityFrameworkPackage(packageName)) {
        return pkg;
      }
      return (await release(packageName)).specifier;
    },

    /**
     * Returns the version of a community framework package that the resolved release selects, to
     * download its example stories. Returns `undefined` for every other package, or when the
     * registry lookup fails.
     */
    async version(packageName: string): Promise<string | undefined> {
      if (!isCommunityFrameworkPackage(packageName)) {
        return undefined;
      }
      const { version } = await release(packageName);
      return version ?? (await lookUpVersion(packageManager, packageName)) ?? undefined;
    },
  };
}
