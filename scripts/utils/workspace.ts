import { readFileSync } from 'node:fs';

import memoize from 'memoizerific';
import { join } from 'pathe';

import { getWorkspaceDirs } from '../ci/utils/workspace.ts';
import { ROOT_DIRECTORY } from './constants.ts';

export type Workspace = { name: string; location: string };

type PackageJson = { name?: string; private?: boolean };

/**
 * Get the list of code workspaces in the monorepo, excluding the root and scripts packages.
 * Locations are relative to the code directory.
 */
export async function getCodeWorkspaces(includePrivate = true) {
  return getWorkspaceDirs()
    .map((location) => {
      const packageJson = JSON.parse(
        readFileSync(join(ROOT_DIRECTORY, location, 'package.json'), 'utf8')
      ) as PackageJson;
      if (!packageJson.name) {
        throw new Error(`${location}/package.json has no package name`);
      }
      return { name: packageJson.name, location, private: packageJson.private === true };
    })
    .filter((it) => includePrivate || !it.private)
    .filter(({ name }) => name !== '@storybook/root' && name !== '@storybook/scripts')
    .map(({ name, location }) => ({
      name,
      // strip code from the location for backwards compatibility
      location: location === 'code' ? '.' : location.replace('code/', ''),
    })) satisfies Workspace[];
}

const getWorkspacesMemo = memoize(1)(getCodeWorkspaces);

export async function workspacePath(type: string, packageName: string) {
  const workspaces = await getWorkspacesMemo();
  const workspace = workspaces.find((w) => w.name === packageName);
  if (!workspace) {
    throw new Error(`Unknown ${type} '${packageName}', not in pnpm workspace!`);
  }
  return workspace.location;
}
