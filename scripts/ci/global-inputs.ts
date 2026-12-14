import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const GLOBAL_INPUTS = [
  /(^|\/)(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.npmrc|nx\.json|\.nvmrc|tsconfig[^/]*\.json|vite(st)?((\.[\w-]+)*\.(config|workspace|shared|setup)|-setup)\.[^/]*)$/,
  /^(patches|code\/__mocks__)\//,
];

/** A change to a global input can affect any test, so it needs the full suite. */
export const isGlobalInput = (file: string) => GLOBAL_INPUTS.some((pattern) => pattern.test(file));

/** Tests read fixtures and snapshots from disk, so `vitest related` cannot trace them to a test. */
export const isTestFixture = (file: string) => /(^|\/)(__[^/]+__|fixtures)\//.test(file);

const ROOT = join(import.meta.dirname, '../..');

const WORKSPACE_GROUPS: string[] = JSON.parse(
  readFileSync(join(ROOT, 'package.json'), 'utf8')
).workspaces.packages.flatMap((glob: string) => (glob.endsWith('/*') ? [dirname(glob)] : []));

/**
 * Return the directory of the workspace package whose manifest `file` is. The manifests of `code`,
 * `code/core` and `scripts` are not matched, so they keep running the full unit suite.
 */
export const getWorkspaceManifestDir = (file: string) => {
  const dir = dirname(file);
  return file.endsWith('/package.json') && WORKSPACE_GROUPS.includes(dirname(dir))
    ? dir
    : undefined;
};

const externalLockfileEntries = (lockfile: string) =>
  new Set(
    lockfile.split('\n\n').filter((entry) => !/^ {2}resolution: ".+@workspace:/m.test(entry))
  );

/** Whether two `yarn.lock` versions differ only in the entries Yarn writes for workspaces. */
export const changesOnlyWorkspaceEntries = (before: string, after: string) => {
  const [base, head] = [externalLockfileEntries(before), externalLockfileEntries(after)];
  return base.size === head.size && [...base].every((entry) => head.has(entry));
};
