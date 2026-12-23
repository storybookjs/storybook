import { gunzipSync } from 'node:zlib';

import { SEMVER, versionLine } from './cycle.ts';
import { storybookCommit, type StorybookCommit } from './github.ts';
import type { CatalogEntry } from './schema.ts';

// A run upgrades to a release on npm, or with `build` to the build that pkg.pr.new holds of one
// commit of storybookjs/storybook. A build carries the version of the monorepo at that commit, which
// is usually the last prerelease, so only `build` tells the two apart.
export interface Target {
  version: string;
  build?: string | undefined;
}

export const BUILD_COMMIT = /^[0-9a-f]{40}$/;

// The release or build whose records a collect reads, from its --version and --build.
export const collectedTarget = (version: string, build: string | undefined): Target => {
  versionLine(version);
  if (build === undefined) {
    return { version };
  }
  if (!BUILD_COMMIT.test(build)) {
    throw new Error(`--build takes the full 40-character SHA of the build, found "${build}".`);
  }
  return { version, build };
};

// The name of a cycle in its branches and in the issues it files, so the findings of a build are
// never sightings of the release whose version it carries.
export const cycleName = ({ version, build }: Target): string =>
  build ? `${version}-build-${build.slice(0, 10)}` : version;

export const buildUrl = (commit: string): string => `https://pkg.pr.new/storybook@${commit}`;

// A build the way a canary comment of a pull request names it: its commit SHA, short or full, or
// its address on pkg.pr.new.
const BUILD_REF =
  /^(?:https:\/\/pkg\.pr\.new\/(?:storybookjs\/storybook\/)?(?:create-)?storybook@)?([0-9a-f]{7,40})$/;

const RELEASE_CLI: Record<CatalogEntry['packageManager'], (version: string) => string> = {
  npm: (version) => `npx storybook@${version}`,
  pnpm: (version) => `pnpm dlx storybook@${version}`,
  yarn: (version) => `yarn dlx storybook@${version}`,
  bun: (version) => `bunx storybook@${version}`,
};

// The upgrade reads the pkg.pr.new address from the command line that started it and writes the
// address of each Storybook package of the build into package.json, so the CLI of a build runs
// through npx whatever the project's package manager is.
export const upgradeTarget = (
  { version, build }: Target,
  packageManager: CatalogEntry['packageManager']
) => {
  if (!build) {
    return {
      cli: RELEASE_CLI[packageManager](version),
      npxCli: `npx storybook@${version}`,
      title: version,
      upgradeNote: '',
      guideRef: `v${version}`,
      cycleName: version,
    };
  }
  const cli = `npx --yes --allow-remote=all ${buildUrl(build)}`;
  return {
    cli,
    npxCli: cli,
    title: `${version} (the build of storybookjs/storybook commit ${build})`,
    upgradeNote:
      ' In each changed `package.json` the Storybook packages name an address on pkg.pr.new in place of a version range: that is how a build installs, and no finding.',
    guideRef: build,
    cycleName: cycleName({ version, build }),
  };
};

const parts = (version: string): number[] => version.split('-')[0]!.split('.').map(Number);

const compare = (a: string, b: string): number => {
  const other = parts(b);
  return parts(a).reduce((order, part, index) => order || part - other[index]!, 0);
};

// The newest stable version below the tested one: what a finding has to pass on to be a regression.
export const newestStableBelow = (version: string, published: string[]): string | undefined =>
  published
    .filter((candidate) => /^\d+\.\d+\.\d+$/.test(candidate) && compare(candidate, version) < 0)
    .toSorted(compare)
    .at(-1);

export const stableBefore = async (version: string, load: Load = fetch): Promise<string> => {
  const url = 'https://registry.npmjs.org/storybook';
  const response = await load(url);
  if (!response.ok) {
    throw new Error(`${url} answered HTTP ${response.status}.`);
  }
  const { versions } = (await response.json()) as { versions: Record<string, unknown> };
  const stable = newestStableBelow(version, Object.keys(versions));
  if (!stable) {
    throw new Error(`npm has no stable Storybook version below ${version}.`);
  }
  return stable;
};

const NO_BUILD =
  'pkg.pr.new holds a build of every push to next, and of every push to a pull request of storybookjs/storybook that a maintainer labelled ci:canary.';

const tarEntry = (tar: Buffer, wanted: string): Buffer | undefined => {
  const field = (header: Buffer, start: number, end: number) =>
    header.toString('latin1', start, end).replace(/\0.*$/s, '').trim();
  for (let at = 0; at + 512 <= tar.length;) {
    const header = tar.subarray(at, at + 512);
    const name = field(header, 0, 100);
    if (!name) {
      return undefined;
    }
    const size = Number.parseInt(field(header, 124, 136), 8);
    const body = at + 512;
    if (name === wanted) {
      return tar.subarray(body, body + size);
    }
    at = body + Math.ceil(size / 512) * 512;
  }
  return undefined;
};

type Load = (url: string) => Promise<Response>;

const reasonOf = (error: unknown) => {
  const { message, cause } = error as Error;
  return cause instanceof Error ? `${message}: ${cause.message}` : message;
};

// Read the version that the build of `commit` installs, from the package.json in its tarball, or
// the one line that says why there is none.
const buildVersion = async (
  commit: string,
  load: Load
): Promise<{ version: string } | { refusal: string }> => {
  const url = buildUrl(commit);
  try {
    const response = await load(url);
    if (response.status === 404) {
      return { refusal: `${url} does not exist. ${NO_BUILD}` };
    }
    if (!response.ok) {
      return { refusal: `${url} answered HTTP ${response.status}.` };
    }
    const manifest = tarEntry(
      gunzipSync(Buffer.from(await response.arrayBuffer())),
      'package/package.json'
    );
    const version: unknown = manifest ? JSON.parse(manifest.toString('utf8')).version : undefined;
    return typeof version === 'string' && SEMVER.test(version)
      ? { version }
      : { refusal: `${url} holds no package.json with a Storybook version.` };
  } catch (error) {
    return { refusal: `${url} could not be read: ${reasonOf(error)}.` };
  }
};

const fullCommit = (
  ref: string,
  commitOf: (ref: string) => StorybookCommit
): { commit: string } | { refusal: string } => {
  try {
    const { sha } = commitOf(ref);
    return sha.startsWith(ref)
      ? { commit: sha }
      : { refusal: `GitHub answered the commit ${sha} for ${ref}.` };
  } catch (error) {
    return { refusal: `No commit ${ref} in storybookjs/storybook: ${reasonOf(error)}` };
  }
};

// Resolve a build as a canary comment names it to its full commit, which names one build and one
// migration guide, and to the version that build installs.
export const resolveBuild = async (
  given: string,
  load: Load = fetch,
  commitOf: (ref: string) => StorybookCommit = storybookCommit
): Promise<{ commit: string; version: string } | { refusal: string }> => {
  const ref = BUILD_REF.exec(given.trim())?.[1];
  if (!ref) {
    return {
      refusal: `A build is the commit SHA of a build of storybookjs/storybook, short or full, or its address such as ${buildUrl('f9e865b')}, found "${given}".`,
    };
  }
  const resolved = ref.length === 40 ? { commit: ref } : fullCommit(ref, commitOf);
  if ('refusal' in resolved) {
    return resolved;
  }
  const found = await buildVersion(resolved.commit, load);
  return 'version' in found ? { commit: resolved.commit, version: found.version } : found;
};
