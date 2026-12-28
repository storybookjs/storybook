import assert from 'node:assert/strict';

/** Keep the requested import exact while reading metadata from its owning package. */
export function federationPackageName(specifier: string) {
  const match = /^((?:@[\w.-]+\/)?[\w-][\w.-]*)(?:\/[\w-][\w.-]*)*$/.exec(specifier);
  assert(match, `Expected a replaceable package name or subpath, received "${specifier}"`);
  return match[1];
}
