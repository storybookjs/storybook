import { describe, expect, test, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';
import type { PackageJson } from 'storybook/internal/types';

import { blocker } from './block-dependencies-versions.ts';

vi.mock('storybook/internal/node-logger', () => ({
  CLI_COLORS: {
    info: (message: string) => message,
    warning: (message: string) => message,
  },
}));

vi.mock('../util.ts', () => ({
  shortenPath: (path: string) => path,
}));

type GateVersions = Record<string, string | null | (() => Promise<string | null>)>;

const createPackageManager = (
  installed: Record<string, string | PackageJson>,
  gateVersions: GateVersions = {}
): JsPackageManager =>
  ({
    getModulePackageJSON: async (packageName: string): Promise<PackageJson | null> => {
      const packageJson = installed[packageName];

      if (!packageJson) {
        return null;
      }

      return typeof packageJson === 'string'
        ? { name: packageName, version: packageJson }
        : packageJson;
    },
    getInstalledVersion: async (packageName: string) => {
      const gateVersion = gateVersions[packageName] ?? null;

      return typeof gateVersion === 'function' ? gateVersion() : gateVersion;
    },
  }) as JsPackageManager;

const createCheckOptions = (packageManager: JsPackageManager) => ({
  packageManager,
  mainConfig: { stories: [] },
  mainConfigPath: '.storybook/main.ts',
  configDir: '.storybook',
  storiesPaths: [],
});

describe('dependenciesVersions blocker', () => {
  test.each(['10.0.0', '10.7.1', '10.8.2'])(
    'blocks Preact %s before upgrading',
    async (version) => {
      const result = await blocker.check(
        createCheckOptions(createPackageManager({ preact: version }))
      );

      expect(result).toEqual([
        {
          packageName: 'preact',
          installedVersion: version,
          minimumVersion: '10.9.0',
        },
      ]);
    }
  );

  test.each(['10.9.0', '10.29.8', '11.0.0-rc.2'])('accepts Preact %s', async (version) => {
    const result = await blocker.check(
      createCheckOptions(createPackageManager({ preact: version }))
    );

    expect(result).toBe(false);
  });

  test('blocks on Next.js 14 with a message linking the migration guide', async () => {
    const packageManager = createPackageManager({ next: '14.1.0' });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toEqual([
      {
        packageName: 'next',
        installedVersion: '14.1.0',
        minimumVersion: '15.0.0',
      },
    ]);

    if (!result) {
      throw new Error('Expected the blocker to block on Next.js 14');
    }

    const logged = blocker.log(result)[0];

    expect(logged.title).toBe('Next.js 15 support removed');
    expect(logged.message).toContain('Support for Next.js < 15 has been removed.');
    expect(logged.link).toBe(
      'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#nextjs-require-v15-and-up'
    );
  });

  test.each(['15.0.0', '16.0.0'])('passes on Next.js %s', async (version) => {
    const packageManager = createPackageManager({ next: version });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test.each(['4.5.2', '5.4.21', '6.2.2'])('blocks Vite %s before upgrading', async (version) => {
    const packageManager = createPackageManager({ vite: version });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toEqual([
      {
        packageName: 'vite',
        installedVersion: version,
        minimumVersion: '6.3.0',
      },
    ]);

    if (!result) {
      throw new Error(`Expected Vite ${version} to be blocked`);
    }

    const logged = blocker.log(result)[0];

    expect(logged.title).toBe('Vite 6.3 or newer required');
    expect(logged.message).toContain('Support for Vite < 6.3.0 has been removed.');
    expect(logged.message).toContain(`You are currently using Vite ${version}.`);
    expect(logged.link).toBe(
      'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#vite-requires-vite-63-or-higher'
    );
  });

  test('accepts Vite+ installed as vite by the Vite version it bundles', async () => {
    const packageManager = createPackageManager({
      vite: {
        name: '@voidzero-dev/vite-plus-core',
        version: '1.4.0',
        bundledVersions: { vite: '8.3.5', rolldown: '1.2.15', tsdown: '0.23.1' },
      },
    });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test('blocks Vite+ installed as vite when the Vite it bundles is too old', async () => {
    const packageManager = createPackageManager({
      vite: {
        name: '@voidzero-dev/vite-plus-core',
        version: '1.4.0',
        bundledVersions: { vite: '6.2.2', rolldown: '1.2.15', tsdown: '0.23.1' },
      },
    });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toEqual([
      {
        packageName: 'vite',
        installedVersion: '6.2.2',
        minimumVersion: '6.3.0',
      },
    ]);
  });

  test('blocks Vite prereleases of the floor version', async () => {
    const result = await blocker.check(
      createCheckOptions(createPackageManager({ vite: '6.3.0-beta.0' }))
    );

    expect(result).toEqual([
      {
        packageName: 'vite',
        installedVersion: '6.3.0-beta.0',
        minimumVersion: '6.3.0',
      },
    ]);
  });

  test.each(['6.3.0', '6.4.4', '7.1.2'])('accepts Vite %s', async (version) => {
    const packageManager = createPackageManager({ vite: version });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test('@angular/core 20 is blocked with message and migration anchor', async () => {
    const packageManager = createPackageManager({ '@angular/core': '20.0.0' });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toEqual([
      {
        packageName: '@angular/core',
        installedVersion: '20.0.0',
        minimumVersion: '21.0.0',
      },
    ]);

    if (!result) {
      throw new Error('Expected @angular/core 20.0.0 to be blocked');
    }

    const logged = blocker.log(result)[0];

    expect(logged.title).toBe('Require Angular v21 and up');
    expect(logged.message).toContain('Support for Angular < 21 has been removed.');
    expect(logged.link).toBe(
      'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#angular-requires-angular-21-or-higher'
    );
  });

  test.each(['21.0.0', '22.1.0'])('@angular/core %s is not blocked', async (version) => {
    const packageManager = createPackageManager({ '@angular/core': version });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test.each(['2.70.3', '3.0.0-next.30'])(
    '@sveltejs/kit %s is blocked with message and migration anchor',
    async (version) => {
      const packageManager = createPackageManager(
        { '@sveltejs/kit': version },
        { '@storybook/sveltekit': '10.0.0' }
      );

      const result = await blocker.check(createCheckOptions(packageManager));

      expect(result).toEqual([
        {
          packageName: '@sveltejs/kit',
          installedVersion: version,
          minimumVersion: '3.0.0',
        },
      ]);

      if (!result) {
        throw new Error(`Expected @sveltejs/kit ${version} to be blocked`);
      }

      const logged = blocker.log(result)[0];

      expect(logged.title).toBe('Require SvelteKit v3 and up');
      expect(logged.message).toContain('npx sv migrate sveltekit-3');
      expect(logged.link).toBe(
        'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#sveltekit-require-v3-and-up'
      );
    }
  );

  test.each(['3.0.0', '3.1.2'])('@sveltejs/kit %s is not blocked', async (version) => {
    const packageManager = createPackageManager(
      { '@sveltejs/kit': version },
      { '@storybook/sveltekit': '10.0.0' }
    );

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test('does not block on @sveltejs/kit 2 without @storybook/sveltekit installed', async () => {
    const manager = createPackageManager({ '@sveltejs/kit': '2.70.3' });
    const gateSpy = vi.spyOn(manager, 'getInstalledVersion');

    const result = await blocker.check(createCheckOptions(manager));

    expect(result).toBe(false);
    expect(gateSpy).toHaveBeenCalledWith('@storybook/sveltekit');
  });

  test('blocks on @sveltejs/kit 2 when @storybook/sveltekit is installed', async () => {
    const packageManager = createPackageManager(
      { '@sveltejs/kit': '2.70.3' },
      { '@storybook/sveltekit': '10.0.0' }
    );

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toEqual([
      {
        packageName: '@sveltejs/kit',
        installedVersion: '2.70.3',
        minimumVersion: '3.0.0',
      },
    ]);

    if (!result) {
      throw new Error('Expected @sveltejs/kit 2.70.3 to be blocked');
    }

    const logged = blocker.log(result)[0];

    expect(logged.title).toBe('Require SvelteKit v3 and up');
  });

  test('missing @angular/core does not block', async () => {
    const packageManager = createPackageManager({});

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test('reports every dependency below its floor, not only the first', async () => {
    const packageManager = {
      ...createPackageManager(
        { next: '14.9.9', vite: '5.4.21', vitest: '3.2.4', typescript: '5.8.2' },
        { '@storybook/addon-vitest': '11.0.0' }
      ),
      isDependencyInstalled: (packageName: string): boolean => packageName === 'typescript',
    } as JsPackageManager;

    const result = await blocker.check({
      ...createCheckOptions(packageManager),
      mainConfig: { stories: [], framework: '@storybook/nextjs-vite' },
    });

    expect(result).toEqual([
      { packageName: 'next', installedVersion: '14.9.9', minimumVersion: '15.0.0' },
      { packageName: 'vite', installedVersion: '5.4.21', minimumVersion: '6.3.0' },
      { packageName: 'typescript', installedVersion: '5.8.2', minimumVersion: '5.9.0' },
      { packageName: 'vitest', installedVersion: '3.2.4', minimumVersion: '4.0.0' },
    ]);
  });

  test('blocks Vite below 6.3 next to a React 0.0.0 experimental build', async () => {
    const experimental = '0.0.0-experimental-4cb07d14-20250411';
    const packageManager = createPackageManager({
      react: experimental,
      'react-dom': experimental,
      vite: '5.4.21',
    });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toEqual([
      { packageName: 'vite', installedVersion: '5.4.21', minimumVersion: '6.3.0' },
    ]);
  });

  test('still reports the other floors when the addon lookup throws', async () => {
    const packageManager = createPackageManager(
      { next: '14.9.9' },
      { '@storybook/addon-vitest': () => Promise.reject(new Error('version detection failed')) }
    );

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toEqual([
      { packageName: 'next', installedVersion: '14.9.9', minimumVersion: '15.0.0' },
    ]);
  });

  test('blocks on Vitest 3 when @storybook/addon-vitest is installed', async () => {
    const packageManager = createPackageManager(
      { vitest: '3.2.4' },
      {
        '@storybook/addon-vitest': '11.0.0',
      }
    );

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toEqual([
      {
        packageName: 'vitest',
        installedVersion: '3.2.4',
        minimumVersion: '4.0.0',
      },
    ]);
  });

  test('does not block on Vitest 3 without the addon', async () => {
    const manager = createPackageManager({ vitest: '3.2.4' });
    const addonSpy = vi.spyOn(manager, 'getInstalledVersion');

    const result = await blocker.check(createCheckOptions(manager));

    expect(result).toBe(false);
    expect(addonSpy).toHaveBeenCalledWith('@storybook/addon-vitest');
  });

  test('passes at the Vitest 4.0.0 boundary with the addon installed', async () => {
    const packageManager = createPackageManager(
      { vitest: '4.0.0' },
      {
        '@storybook/addon-vitest': '11.0.0',
      }
    );

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test('does not block when the addon is installed but Vitest is absent', async () => {
    const manager = createPackageManager({}, { '@storybook/addon-vitest': '11.0.0' });
    const moduleSpy = vi.spyOn(manager, 'getModulePackageJSON');

    const result = await blocker.check(createCheckOptions(manager));

    expect(result).toBe(false);
    expect(moduleSpy.mock.calls.map(([packageName]) => packageName)).toContain('vitest');
  });

  test('accepts Vite+ installed as vitest by the Vitest version it bundles', async () => {
    const packageManager = createPackageManager(
      {
        vitest: {
          name: '@voidzero-dev/vite-plus-test',
          version: '0.1.16',
          bundledVersions: { vitest: '4.1.2' },
        },
      },
      { '@storybook/addon-vitest': '11.0.0' }
    );

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test('does not block when the addon lookup throws', async () => {
    const packageManager = createPackageManager(
      {},
      {
        '@storybook/addon-vitest': () => Promise.reject(new Error('version detection failed')),
      }
    );

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test('logs the Vitest 4 requirement for addon-vitest projects', () => {
    const logged = blocker.log([
      {
        installedVersion: '3.2.4',
        packageName: 'vitest',
        minimumVersion: '4.0.0',
      },
    ])[0];

    expect(logged.title).toBe('Vitest 4 required by @storybook/addon-vitest');
    expect(logged.message).toMatchInlineSnapshot(`
      "The addon requires Vitest 4.0.0 or higher. You are currently using Vitest 3.2.4.

      Please upgrade Vitest to 4.0.0 or higher before upgrading Storybook:
      1. Update vitest (and any @vitest/* packages) in your project to version 4
      2. Run your test suite to verify the migration"
    `);
    expect(logged.link).toBe(
      'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#vitest-addon-requires-vitest-40-or-higher'
    );
  });

  test('logs shared dependencies through the default case', () => {
    const logged = blocker.log([
      {
        installedVersion: '4.0.0',
        packageName: 'react-scripts',
        minimumVersion: '5.0.0',
      },
    ])[0];

    expect(logged.title).toBe('react-scripts version < 5.0.0 support removed');
  });

  test('blocks on react 17 with a message linking the migration guide', async () => {
    const packageManager = createPackageManager({ react: '17.0.0', 'react-dom': '17.0.0' });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toEqual([
      { packageName: 'react', installedVersion: '17.0.0', minimumVersion: '18.0.0' },
      { packageName: 'react-dom', installedVersion: '17.0.0', minimumVersion: '18.0.0' },
    ]);

    if (!result) {
      throw new Error('Expected the blocker to block on react 17');
    }

    const logged = blocker.log(result)[0];

    expect(logged.title).toBe('React 18 or newer required');
    expect(logged.message).toContain('Support for React < 18 has been removed');
    expect(logged.link).toBe(
      'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#react-require-v18-and-up'
    );
  });

  test('blocks on react-dom 17 when react itself is current', async () => {
    const packageManager = createPackageManager({ react: '18.2.0', 'react-dom': '17.0.2' });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toEqual([
      {
        packageName: 'react-dom',
        installedVersion: '17.0.2',
        minimumVersion: '18.0.0',
      },
    ]);
  });

  test('passes on react 18', async () => {
    const packageManager = createPackageManager({ react: '18.2.0', 'react-dom': '18.2.0' });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test('passes on react 19', async () => {
    const packageManager = createPackageManager({ react: '19.0.0', 'react-dom': '19.0.0' });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  test('passes on react 0.0.0 experimental builds, matching the shim treatment', async () => {
    const packageManager = createPackageManager({
      react: '0.0.0-experimental-4cb07d14-20250411',
      'react-dom': '0.0.0-experimental-4cb07d14-20250411',
    });

    const result = await blocker.check(createCheckOptions(packageManager));

    expect(result).toBe(false);
  });

  const createTypeScriptCheck = ({
    framework,
    typescript,
    declared = true,
    installed = {},
  }: {
    framework: string;
    typescript: string;
    declared?: boolean;
    installed?: Record<string, string>;
  }) => {
    const packageManager = {
      ...createPackageManager({ ...installed, typescript }),
      isDependencyInstalled: (packageName: string) => declared && packageName === 'typescript',
    } as JsPackageManager;

    return { ...createCheckOptions(packageManager), mainConfig: { stories: [], framework } };
  };

  test.each([
    ['@storybook/nextjs-vite', '5.8.2'],
    ['@storybook/vue3-vite', '5.4.5'],
    ['@storybook/svelte-vite', '5.8.3'],
    ['@storybook/web-components-vite', '4.9.5'],
    ['@storybook/angular', '5.8.2'],
    ['@storybook/angular-vite', '5.8.2'],
  ])(
    'blocks a declared TypeScript below 5.9 in a %s project, naming both versions',
    async (framework, version) => {
      const result = await blocker.check(createTypeScriptCheck({ framework, typescript: version }));

      expect(result).toEqual([
        {
          packageName: 'typescript',
          installedVersion: version,
          minimumVersion: '5.9.0',
        },
      ]);

      const logged = blocker.log(result as Exclude<typeof result, false>)[0];

      expect(logged.title).toBe('TypeScript 5.9 or newer required');
      expect(logged.message).toContain(`You are currently using TypeScript ${version}.`);
      expect(logged.link).toBe(
        'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#typescript-59-or-newer'
      );
    }
  );

  test.each(['5.9.2', '6.0.2', '7.0.2'])(
    'accepts TypeScript %s in a React project',
    async (version) => {
      const result = await blocker.check(
        createTypeScriptCheck({
          framework: '@storybook/react-vite',
          typescript: version,
        })
      );

      expect(result).toBe(false);
    }
  );

  test('does not block a TypeScript below 5.9 that only another dependency installs', async () => {
    const result = await blocker.check(
      createTypeScriptCheck({
        framework: '@storybook/vue3-vite',
        typescript: '5.8.3',
        declared: false,
      })
    );

    expect(result).toBe(false);
  });

  test('blocks a declared TypeScript below 5.9 next to a React 0.0.0 experimental build', async () => {
    const experimental = '0.0.0-experimental-4cb07d14-20250411';

    const result = await blocker.check(
      createTypeScriptCheck({
        framework: '@storybook/react-vite',
        typescript: '5.8.2',
        installed: { react: experimental, 'react-dom': experimental },
      })
    );

    expect(result).toEqual([
      {
        packageName: 'typescript',
        installedVersion: '5.8.2',
        minimumVersion: '5.9.0',
      },
    ]);
  });

  test('reads TypeScript from the package that holds the Storybook config', async () => {
    // The workspace root declares Storybook and TypeScript 6.0.2, while the app holding
    // .storybook declares TypeScript 5.8.2 and gets its own copy in its node_modules.
    const workspaceRoot = '/repo';
    const app = '/repo/packages/app';
    const packageManager = {
      instanceDir: app,
      getModulePackageJSON: async (packageName: string, cwd = workspaceRoot) =>
        packageName === 'typescript'
          ? { name: 'typescript', version: cwd === app ? '5.8.2' : '6.0.2' }
          : null,
      getInstalledVersion: async () => null,
      isDependencyInstalled: (packageName: string) => packageName === 'typescript',
    } as unknown as JsPackageManager;

    const result = await blocker.check({
      ...createCheckOptions(packageManager),
      mainConfig: { stories: [], framework: '@storybook/react-vite' },
    });

    expect(result).toEqual([
      {
        packageName: 'typescript',
        installedVersion: '5.8.2',
        minimumVersion: '5.9.0',
      },
    ]);
  });

  test('does not block a declared TypeScript 5.8 in a Preact project', async () => {
    const result = await blocker.check(
      createTypeScriptCheck({
        framework: '@storybook/preact-vite',
        typescript: '5.8.2',
      })
    );

    expect(result).toBe(false);
  });
});
