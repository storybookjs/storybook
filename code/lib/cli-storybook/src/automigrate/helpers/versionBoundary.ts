import * as verkit from 'verkit';

/**
 * Whether an upgrade crosses the version that introduced something.
 *
 * Versions are coerced so a prerelease counts as reaching the release: `>=10.5.0` does not match
 * `10.5.0-rc.1` in semver, even with `includePrerelease`. Without coercion an RC user is skipped on
 * the crossing upgrade and then skipped again on the stable one, because by then their
 * before-version is already past the boundary.
 */
export const crossesVersionBoundary = (
  beforeVersion: string,
  targetVersion: string,
  introducedIn: string
): boolean => {
  const before = verkit.coerce(beforeVersion);
  const target = verkit.coerce(targetVersion);
  if (!before || !target) {
    return false;
  }
  return (
    verkit.isLessThan(before, introducedIn) && verkit.isGreaterThanOrEqual(target, introducedIn)
  );
};

export const isAtOrPastVersion = (version: string, introducedIn: string): boolean => {
  const coerced = verkit.coerce(version);
  return coerced !== null && verkit.isGreaterThanOrEqual(coerced, introducedIn);
};
