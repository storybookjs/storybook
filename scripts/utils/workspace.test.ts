import { readFileSync } from 'node:fs';

import { join } from 'pathe';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { getCodeWorkspaces } from './workspace.ts';

const ROOT = join(import.meta.dirname, '../..');

type Workspace = { name: string; location: string };
type PackageJson = { name?: string; private?: boolean };

const lockfile = parse(readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8'));

const expectedWorkspaces = Object.keys(lockfile.importers)
  .filter((importer) => importer !== '.')
  .map((importer) => {
    const packageJson = JSON.parse(
      readFileSync(join(ROOT, importer, 'package.json'), 'utf8')
    ) as PackageJson;
    return {
      name: packageJson.name,
      location: importer === 'code' ? '.' : importer.replace(/^code\//, ''),
      private: packageJson.private === true,
    };
  })
  .filter(
    (workspace): workspace is { name: string; location: string; private: boolean } =>
      workspace.name !== undefined &&
      workspace.name !== '@storybook/root' &&
      workspace.name !== '@storybook/scripts'
  )
  .sort((a, b) => a.location.localeCompare(b.location));

describe('getCodeWorkspaces', () => {
  it('lists the same workspace metadata as pnpm', async () => {
    expect(await getCodeWorkspaces()).toEqual(
      expectedWorkspaces.map(({ name, location }): Workspace => ({ name, location }))
    );
  });

  it('filters private workspaces when requested', async () => {
    expect(await getCodeWorkspaces(false)).toEqual(
      expectedWorkspaces
        .filter(({ private: isPrivate }) => !isPrivate)
        .map(({ name, location }): Workspace => ({ name, location }))
    );
  });
});
