import { stripVTControlCharacters } from 'node:util';

import { describe, expect, it } from 'vitest';

import type { JsPackageManager, PackageJson } from 'storybook/internal/common';

import {
  getUnmetPeerDependencies,
  getUnmetPeerDependenciesSummary,
} from './getUnmetPeerDependencies.ts';

const createPackageManager = (
  dependencies: Record<string, string>,
  installed: Record<string, PackageJson>
) =>
  ({
    getAllDependencies: () => dependencies,
    getModulePackageJSON: async (name: string) => installed[name] ?? null,
  }) as unknown as JsPackageManager;

describe('getUnmetPeerDependencies', () => {
  it('reports the SvelteKit and Vite versions that @storybook/sveltekit does not support', async () => {
    const packageManager = createPackageManager(
      { '@storybook/sveltekit': '^11.0.0', '@sveltejs/kit': '^2.0.0', vite: '^6.0.0' },
      {
        '@storybook/sveltekit': {
          name: '@storybook/sveltekit',
          version: '11.0.0',
          peerDependencies: {
            '@sveltejs/kit': '^3.0.0',
            storybook: '^11.0.0',
            svelte: '^5.0.0',
            vite: '^8.0.0',
          },
        },
        '@sveltejs/kit': { name: '@sveltejs/kit', version: '2.52.2' },
        svelte: { name: 'svelte', version: '5.59.2' },
        vite: { name: 'vite', version: '6.4.3' },
        storybook: { name: 'storybook', version: '10.3.3' },
      }
    );

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([
      {
        packageName: '@storybook/sveltekit',
        packageVersion: '11.0.0',
        peerName: '@sveltejs/kit',
        peerRange: '^3.0.0',
        installedVersion: '2.52.2',
      },
      {
        packageName: '@storybook/sveltekit',
        packageVersion: '11.0.0',
        peerName: 'vite',
        peerRange: '^8.0.0',
        installedVersion: '6.4.3',
      },
    ]);
  });

  it('reports Angular peers that @storybook/angular-vite does not support', async () => {
    const packageManager = createPackageManager(
      { '@storybook/angular-vite': '^11.0.0' },
      {
        '@storybook/angular-vite': {
          name: '@storybook/angular-vite',
          version: '11.0.0',
          peerDependencies: { '@angular/core': '>=21.0.0 < 23.0.0', vite: '>=8.0.0' },
        },
        '@angular/core': { name: '@angular/core', version: '20.3.0' },
        vite: { name: 'vite', version: '8.1.0' },
      }
    );

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([
      expect.objectContaining({ peerName: '@angular/core', installedVersion: '20.3.0' }),
    ]);
  });

  it('reads the version Vite+ bundles instead of its own', async () => {
    const packageManager = createPackageManager(
      { '@storybook/sveltekit': '^11.0.0' },
      {
        '@storybook/sveltekit': {
          name: '@storybook/sveltekit',
          version: '11.0.0',
          peerDependencies: { vite: '^8.0.0' },
        },
        vite: { name: 'vite', version: '0.1.16', bundledVersions: { vite: '8.0.3' } },
      }
    );

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([]);
  });

  it('skips peers that are not installed, not valid ranges, or are Storybook packages', async () => {
    const packageManager = createPackageManager(
      { '@storybook/react-vite': '^11.0.0' },
      {
        '@storybook/react-vite': {
          name: '@storybook/react-vite',
          version: '11.0.0',
          peerDependencies: {
            react: '^18.0.0 || ^19.0.0',
            typescript: '^5.9.0',
            storybook: '^11.0.0',
            '@storybook/test': 'workspace:*',
          },
        },
        react: { name: 'react', version: '19.1.0' },
        storybook: { name: 'storybook', version: '10.3.3' },
      }
    );

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([]);
  });

  it('only inspects Storybook packages', async () => {
    const packageManager = createPackageManager(
      { 'some-plugin': '^1.0.0' },
      {
        'some-plugin': {
          name: 'some-plugin',
          version: '1.0.0',
          peerDependencies: { vite: '^8.0.0' },
        },
        vite: { name: 'vite', version: '6.4.3' },
      }
    );

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([]);
  });

  it('reports an installed version newer than the range', async () => {
    const packageManager = createPackageManager(
      { '@storybook/angular': '^11.0.0' },
      {
        '@storybook/angular': {
          name: '@storybook/angular',
          version: '11.0.0',
          peerDependencies: {
            '@angular/core': '>=21.0.0 < 23.0.0',
            '@angular-devkit/architect': '>=0.2100.0 < 0.2300.0',
          },
        },
        '@angular/core': { name: '@angular/core', version: '23.0.0' },
        '@angular-devkit/architect': { name: '@angular-devkit/architect', version: '0.2101.0' },
      }
    );

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([
      expect.objectContaining({ peerName: '@angular/core', installedVersion: '23.0.0' }),
    ]);
  });

  it.each([
    ['a prerelease of the first version in the range', '3.0.0-next.5', '^3.0.0'],
    ['a prerelease inside a union of majors', '7.0.0-dev.20260101.1', '^5.9.0 || ^7.0.0'],
    ['a prerelease of a lower bound', '21.0.0-rc.1', '>=21.0.0 < 23.0.0'],
    ['a 0.0.0 experimental build', '0.0.0-experimental-1234', '^18.0.0 || ^19.0.0'],
    ['a version that does not parse', 'not-a-version', '^3.0.0'],
    ['an exact prerelease pin', '1.0.6--canary.9.0c3f3b7.0', '1.0.6--canary.9.0c3f3b7.0'],
  ])('does not report %s', async (_, installedVersion, peerRange) => {
    const packageManager = createPackageManager(
      { '@storybook/sveltekit': '^11.0.0' },
      {
        '@storybook/sveltekit': {
          name: '@storybook/sveltekit',
          version: '11.0.0',
          peerDependencies: { peer: peerRange },
        },
        peer: { name: 'peer', version: installedVersion },
      }
    );

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([]);
  });

  it('reports a prerelease of a major the range excludes', async () => {
    const packageManager = createPackageManager(
      { '@storybook/angular': '^11.0.0' },
      {
        '@storybook/angular': {
          name: '@storybook/angular',
          version: '11.0.0',
          peerDependencies: { '@angular/core': '>=21.0.0 < 23.0.0' },
        },
        '@angular/core': { name: '@angular/core', version: '23.0.0-rc.1' },
      }
    );

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([
      expect.objectContaining({ peerName: '@angular/core', installedVersion: '23.0.0-rc.1' }),
    ]);
  });

  it('finds a framework installed only in the workspace package that declares it', async () => {
    const installed: Record<string, PackageJson> = {
      '@storybook/sveltekit': {
        name: '@storybook/sveltekit',
        version: '11.0.0',
        peerDependencies: { '@sveltejs/kit': '^3.0.0' },
      },
      '@sveltejs/kit': { name: '@sveltejs/kit', version: '2.52.2' },
    };
    const packageManager = {
      packageJsonPaths: ['/repo/apps/web/package.json', '/repo/package.json'],
      getAllDependencies: () => ({ storybook: '^11.0.0', '@storybook/sveltekit': '^11.0.0' }),
      getModulePackageJSON: async (name: string, cwd?: string) =>
        cwd === '/repo/apps/web' ? (installed[name] ?? null) : null,
    } as unknown as JsPackageManager;

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([
      expect.objectContaining({ peerName: '@sveltejs/kit', installedVersion: '2.52.2' }),
    ]);
  });

  it('checks the copy nearest to the project when several directories resolve it', async () => {
    const copies: Record<string, Record<string, PackageJson>> = {
      '/repo/apps/web': {
        '@storybook/sveltekit': {
          name: '@storybook/sveltekit',
          version: '11.0.0',
          peerDependencies: { vite: '^8.0.0' },
        },
        vite: { name: 'vite', version: '6.4.3' },
      },
      '/repo': {
        '@storybook/sveltekit': { name: '@storybook/sveltekit', version: '10.3.3' },
        vite: { name: 'vite', version: '8.0.0' },
      },
    };
    const packageManager = {
      packageJsonPaths: ['/repo/apps/web/package.json', '/repo/package.json'],
      getAllDependencies: () => ({ '@storybook/sveltekit': '^11.0.0' }),
      getModulePackageJSON: async (name: string, cwd: string) => copies[cwd]?.[name] ?? null,
    } as unknown as JsPackageManager;

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([
      expect.objectContaining({ packageVersion: '11.0.0', installedVersion: '6.4.3' }),
    ]);
  });

  it('still reports a prerelease of an older major', async () => {
    const packageManager = createPackageManager(
      { '@storybook/sveltekit': '^11.0.0' },
      {
        '@storybook/sveltekit': {
          name: '@storybook/sveltekit',
          version: '11.0.0',
          peerDependencies: { '@sveltejs/kit': '^3.0.0' },
        },
        '@sveltejs/kit': { name: '@sveltejs/kit', version: '2.0.0-next.1' },
      }
    );

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([
      expect.objectContaining({ peerName: '@sveltejs/kit', installedVersion: '2.0.0-next.1' }),
    ]);
  });

  it('only checks an optional peer when the project declares it', async () => {
    const addonVitest = {
      name: '@storybook/addon-vitest',
      version: '11.0.0',
      peerDependencies: { vitest: '^4.0.0', less: '^4.0.0' },
      peerDependenciesMeta: { vitest: { optional: true }, less: { optional: true } } as const,
    };
    const installed = {
      '@storybook/addon-vitest': addonVitest,
      vitest: { name: 'vitest', version: '3.2.0' },
      less: { name: 'less', version: '3.13.1' },
    };

    expect(
      await getUnmetPeerDependencies(
        createPackageManager({ '@storybook/addon-vitest': '^11.0.0', vitest: '^3.2.0' }, installed)
      )
    ).toEqual([expect.objectContaining({ peerName: 'vitest', installedVersion: '3.2.0' })]);
  });

  it('keeps the other peers when one peer package.json cannot be read', async () => {
    const packageManager = {
      getAllDependencies: () => ({ '@storybook/sveltekit': '^11.0.0' }),
      getModulePackageJSON: async (name: string) => {
        if (name === '@storybook/sveltekit') {
          return {
            name,
            version: '11.0.0',
            peerDependencies: { svelte: '^5.0.0', vite: '^8.0.0' },
          };
        }
        if (name === 'svelte') {
          throw new Error('EACCES');
        }
        return { name, version: '6.4.3' };
      },
    } as unknown as JsPackageManager;

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([
      expect.objectContaining({ peerName: 'vite', installedVersion: '6.4.3' }),
    ]);
  });

  it('skips a package whose package.json cannot be read', async () => {
    const packageManager = {
      getAllDependencies: () => ({ '@storybook/sveltekit': '^11.0.0' }),
      getModulePackageJSON: async () => {
        throw new Error('EACCES');
      },
    } as unknown as JsPackageManager;

    expect(await getUnmetPeerDependencies(packageManager)).toEqual([]);
  });
});

describe('getUnmetPeerDependenciesSummary', () => {
  it('is empty when every peer is satisfied', () => {
    expect(getUnmetPeerDependenciesSummary([])).toBe('');
  });

  it('lists each unmet peer with the range and the installed version', () => {
    expect(
      stripVTControlCharacters(
        getUnmetPeerDependenciesSummary([
          {
            packageName: '@storybook/sveltekit',
            packageVersion: '11.0.0',
            peerName: '@sveltejs/kit',
            peerRange: '^3.0.0',
            installedVersion: '2.52.2',
          },
        ])
      )
    ).toMatchInlineSnapshot(`
      "The installed versions of these peer dependencies are outside the range Storybook supports:

      - @storybook/sveltekit@11.0.0 requires @sveltejs/kit@^3.0.0, but 2.52.2 is installed

      Install a version in the required range."
    `);
  });
});
