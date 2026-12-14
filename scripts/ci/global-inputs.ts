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

const sectionOf = (lockfile: string, name: string) =>
  lockfile.split(/^(?=\S)/m).find((section) => section.startsWith(`${name}:`)) ?? '';

// Maps `importer > group > dependency` to its `specifier` and `version`.
const importerEntries = (lockfile: string) => {
  const entries = new Map<string, Record<string, string | undefined>>();
  const path: string[] = [];
  for (const [, indent, key, value] of sectionOf(lockfile, 'importers').matchAll(
    /^( *)(.+?):(?: (.*))?$/gm
  )) {
    const depth = indent.length / 2;
    path.length = depth;
    path[depth] = key;
    if (depth === 4) {
      const name = path.slice(1, 4).join(' > ');
      entries.set(name, { ...entries.get(name), [key]: value });
    }
  }
  return entries;
};

// Maps each `snapshots` key to its whole entry.
const snapshotEntries = (lockfile: string) =>
  new Map(
    sectionOf(lockfile, 'snapshots')
      .split(/^(?= {2}\S)/m)
      .slice(1)
      .map((entry) => [/^ {2}(.+?):(?: \{\})?$/m.exec(entry)?.[1], entry])
  );

/**
 * Whether two `pnpm-lock.yaml` versions differ only in what workspace manifests restate: importer
 * dependencies that are new or have a new specifier, and snapshots that only one version holds.
 * Every other section, and every snapshot both versions hold, is the same.
 */
export const changesOnlyWorkspaceEntries = (before: string, after: string) => {
  const rest = (lockfile: string) =>
    lockfile
      .split(/^(?=\S)/m)
      .filter((section) => !/^(importers|snapshots):/.test(section))
      .join('');
  if (rest(before) !== rest(after)) {
    return false;
  }
  const [importers, snapshots] = [importerEntries(before), snapshotEntries(before)];
  return (
    [...importerEntries(after)].every(([name, { specifier, version }]) => {
      const was = importers.get(name);
      return !was || was.specifier !== specifier || was.version === version;
    }) &&
    [...snapshotEntries(after)].every(
      ([key, entry]) => !snapshots.has(key) || snapshots.get(key) === entry
    )
  );
};
