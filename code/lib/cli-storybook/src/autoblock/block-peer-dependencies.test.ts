import { stripVTControlCharacters } from 'node:util';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type JsPackageManager,
  type PackageJson,
  storybookPeerDependencies,
  versions,
} from 'storybook/internal/common';

import * as verkit from 'verkit';

import { blocker } from './block-peer-dependencies.ts';

const target = versions['@storybook/sveltekit'];
const sveltekitPeers = storybookPeerDependencies['@storybook/sveltekit']!;
const lowestSupported = (range: string) => verkit.normalize(verkit.findMinimumForRange(range)!)!;

type Scenario = {
  dependencies: Record<string, string> | null;
  installed: Record<string, Record<string, PackageJson>>;
  packageJsonPaths: string[];
};

const sveltekitProject = (): Scenario => ({
  dependencies: {
    storybook: '^10.3.3',
    '@storybook/sveltekit': '^10.3.3',
    '@sveltejs/kit': '^2.0.0',
    svelte: '^5.0.0',
    vite: '^6.0.0',
  },
  installed: {
    '/repo': {
      '@storybook/sveltekit': {
        name: '@storybook/sveltekit',
        version: '10.3.3',
        peerDependencies: { '@sveltejs/kit': '^2.0.0', vite: '^5.0.0 || ^6.0.0' },
      },
      '@sveltejs/kit': {
        name: '@sveltejs/kit',
        version: lowestSupported(sveltekitPeers['@sveltejs/kit']),
      },
      svelte: { name: 'svelte', version: lowestSupported(sveltekitPeers.svelte) },
      typescript: { name: 'typescript', version: '1.0.0' },
      vite: { name: 'vite', version: '1.0.0' },
    },
  },
  packageJsonPaths: ['/repo/package.json'],
});

let scenario: Scenario;
let packageManager: JsPackageManager;

const check = () =>
  blocker.check({
    packageManager,
    mainConfig: { stories: [] },
    mainConfigPath: '.storybook/main.ts',
    configDir: '.storybook',
    storiesPaths: [],
  });

describe('peerDependencies blocker', () => {
  beforeEach(() => {
    scenario = sveltekitProject();
    packageManager = {
      get packageJsonPaths() {
        return scenario.packageJsonPaths;
      },
      getAllDependencies: vi.fn(() => {
        if (!scenario.dependencies) {
          throw new Error('EACCES');
        }
        return scenario.dependencies;
      }),
      getModulePackageJSON: vi.fn(
        async (name: string, cwd = '/repo') => scenario.installed[cwd]?.[name] ?? null
      ),
    } as unknown as JsPackageManager;
  });

  it('blocks on peers the project has below what the version being installed requires', async () => {
    const builderVitePeers = storybookPeerDependencies['@storybook/builder-vite']!;

    const result = await check();

    expect(result).toEqual([
      {
        packageName: '@storybook/sveltekit',
        packageVersion: target,
        peerName: 'vite',
        peerRange: sveltekitPeers.vite,
        installedVersion: '1.0.0',
      },
      {
        packageName: '@storybook/builder-vite',
        packageVersion: versions['@storybook/builder-vite'],
        peerName: 'vite',
        peerRange: builderVitePeers.vite,
        installedVersion: '1.0.0',
      },
    ]);
    expect(result && blocker.log(result).title).toBe('Unsupported peer dependency versions');
    expect(
      result &&
        stripVTControlCharacters(blocker.log(result).message)
          .replaceAll(target, '<version>')
          .replace(sveltekitPeers.vite, '<sveltekit range>')
          .replace(builderVitePeers.vite, '<builder-vite range>')
    ).toMatchInlineSnapshot(`
      "The installed versions of these peer dependencies are outside the range Storybook supports:

      - @storybook/sveltekit@<version> requires vite@<sveltekit range>, but 1.0.0 is installed
      - @storybook/builder-vite@<version> requires vite@<builder-vite range>, but 1.0.0 is installed

      Upgrade these dependencies to a version in the required range first, then upgrade Storybook."
    `);
  });

  it('also reports a peer the dependenciesVersions blocker reports', async () => {
    scenario.installed['/repo']['@sveltejs/kit'] = { name: '@sveltejs/kit', version: '1.0.0' };

    expect(await check()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ peerName: '@sveltejs/kit', installedVersion: '1.0.0' }),
        expect.objectContaining({ peerName: 'vite' }),
      ])
    );
  });

  it('does not block when the peers are in range', async () => {
    scenario.installed['/repo'].vite = {
      name: 'vite',
      version: lowestSupported(sveltekitPeers.vite),
    };

    expect(await check()).toBe(false);
  });

  it('checks the peers the framework brings in through its renderer, reporting a shared one once', async () => {
    scenario.dependencies!.typescript = '^1.0.0';
    scenario.installed['/repo'].vite = {
      name: 'vite',
      version: lowestSupported(sveltekitPeers.vite),
    };

    expect(await check()).toEqual([
      expect.objectContaining({ peerName: 'typescript', installedVersion: '1.0.0' }),
    ]);
  });

  it("reports a renderer peer the project declares, even when it doesn't declare the renderer", async () => {
    scenario.dependencies = { '@storybook/react-vite': '^10.3.3', '@types/react': '^1.0.0' };
    scenario.installed['/repo'] = { '@types/react': { name: '@types/react', version: '1.0.0' } };

    expect(await check()).toEqual([
      expect.objectContaining({ packageName: '@storybook/react', peerName: '@types/react' }),
    ]);
  });

  it("doesn't check another framework standing in as the renderer", async () => {
    scenario.dependencies = {
      '@storybook/angular-vite': '^10.3.3',
      '@angular-devkit/build-angular': '^1.0.0',
    };
    scenario.installed['/repo'] = {
      '@angular-devkit/build-angular': { name: '@angular-devkit/build-angular', version: '1.0.0' },
    };

    expect(await check()).toBe(false);
  });

  it("resolves a renderer's peers from its framework when the renderer isn't found", async () => {
    scenario.dependencies = { '@storybook/react-vite': '^10.3.3', '@types/react': '^1.0.0' };
    scenario.packageJsonPaths = ['/repo/apps/web/package.json', '/repo/package.json'];
    scenario.installed = {
      '/repo/apps/web': {
        '@storybook/react-vite': { name: '@storybook/react-vite', version: '10.3.3' },
        '@types/react': { name: '@types/react', version: '1.0.0' },
      },
      '/repo': {
        '@types/react': {
          name: '@types/react',
          version: lowestSupported(storybookPeerDependencies['@storybook/react']!['@types/react']),
        },
      },
    };

    expect(await check()).toEqual([
      expect.objectContaining({ peerName: '@types/react', installedVersion: '1.0.0' }),
    ]);
  });

  it('resolves peers from the workspace package where the framework is installed', async () => {
    scenario.packageJsonPaths = ['/repo/apps/web/package.json', '/repo/package.json'];
    scenario.installed['/repo/apps/web'] = {
      '@storybook/sveltekit': { name: '@storybook/sveltekit', version: '10.3.3' },
      '@sveltejs/kit': {
        name: '@sveltejs/kit',
        version: lowestSupported(sveltekitPeers['@sveltejs/kit']),
      },
      vite: { name: 'vite', version: lowestSupported(sveltekitPeers.vite) },
    };
    scenario.installed['/repo'] = { vite: { name: 'vite', version: '1.0.0' } };

    expect(await check()).toBe(false);
  });

  it('does not block when reading the dependencies throws', async () => {
    scenario.dependencies = null;

    expect(await check()).toBe(false);
  });
});
