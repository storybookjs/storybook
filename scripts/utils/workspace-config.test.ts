import { execFileSync, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import yml from 'yaml';

import { ROOT_DIRECTORY } from './constants.ts';
import { getCodeWorkspaces } from './workspace.ts';

const readRootFile = (fileName: string) => readFileSync(join(ROOT_DIRECTORY, fileName), 'utf8');

describe('workspace config', () => {
  it('loads the Angular Vite plugin from the framework workspace', () => {
    expect(() =>
      execFileSync(
        process.execPath,
        ['--input-type=module', '--eval', "await import('@analogjs/vite-plugin-angular')"],
        { cwd: join(ROOT_DIRECTORY, 'code/frameworks/angular-vite'), stdio: 'pipe' }
      )
    ).not.toThrow();
  });

  it('limits package extensions to exact versions still in the lockfile', () => {
    const { packageExtensions = {} } = yml.parse(readRootFile('pnpm-workspace.yaml'));
    const { packages } = yml.parse(readRootFile('pnpm-lock.yaml'));

    for (const selector of Object.keys(packageExtensions)) {
      expect(
        Object.hasOwn(packages, selector),
        `Remove or update the extension for ${selector}`
      ).toBe(true);
    }
  });

  it('limits trust exceptions to exact versions still in the lockfile', () => {
    const { trustPolicyExclude = [] } = yml.parse(readRootFile('pnpm-workspace.yaml'));
    const { packages } = yml.parse(readRootFile('pnpm-lock.yaml'));
    const seen = new Set<string>();

    for (const selector of trustPolicyExclude) {
      const separator = selector.lastIndexOf('@');
      expect(separator, `Pin ${selector} to an exact version`).toBeGreaterThan(0);
      const name = selector.slice(0, separator);
      expect(seen.has(name), `Combine the versions of ${name} in one entry with ||`).toBe(false);
      seen.add(name);

      for (const version of selector.slice(separator + 1).split('||')) {
        const key = `${name}@${version.trim()}`;
        expect(Object.hasOwn(packages, key), `No locked package for ${key}`).toBe(true);
      }
    }
  });

  // The published `storybook link` runs `yarn link --all` against this monorepo, and Yarn reads its
  // packages from package.json `workspaces`. scripts/ci/global-inputs.ts reads them there too,
  // because the CI config generator runs before any install and has no YAML parser.
  it('mirrors the pnpm-workspace.yaml packages in the root package.json workspaces', () => {
    const { packages } = yml.parse(readRootFile('pnpm-workspace.yaml'));
    const { workspaces } = JSON.parse(readRootFile('package.json'));

    expect(packages.length).toBeGreaterThan(0);
    expect(workspaces.packages).toEqual(packages);
  });

  // pnpm runs root scripts through its shell emulator (`shellEmulator` in pnpm-workspace.yaml).
  it('runs the root preinstall check through pnpm', () => {
    expect(() =>
      execSync('pnpm run --silent preinstall', { cwd: ROOT_DIRECTORY, stdio: 'pipe' })
    ).not.toThrow();
  });

  it('stops the install while node_modules holds a Yarn install', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'storybook-preinstall-'));
    try {
      await writeFile(join(dir, 'package.json'), readRootFile('package.json'));
      await mkdir(join(dir, 'node_modules'));
      await writeFile(join(dir, 'node_modules', '.yarn-state.yml'), '');

      expect(() => execSync('pnpm run --silent preinstall', { cwd: dir, stdio: 'pipe' })).toThrow(
        /node_modules was installed by Yarn/
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  // code/core resolves workspace packages by name at runtime, and pnpm only exposes the ones
  // code/package.json depends on.
  it('links every public workspace package from code/package.json', async () => {
    const { dependencies } = JSON.parse(readRootFile('code/package.json'));
    const publicWorkspaces = await getCodeWorkspaces(false);

    expect(publicWorkspaces.length).toBeGreaterThan(40);
    expect(
      publicWorkspaces
        .map(({ name }) => name)
        .filter((name) => !dependencies[name]?.startsWith('workspace:'))
    ).toEqual([]);
  });
});
