import { readFile, writeFile } from 'node:fs/promises';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';
import * as storybookCommon from 'storybook/internal/common';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import * as memfs from 'memfs';
import { vol } from 'memfs';
import { join } from 'pathe';

import { checkFix, runFix } from '../helpers/fix-test-utils.ts';
import { applyFixes } from '../pipeline.ts';
import { rnOndeviceAddonsToDeviceAddons } from './rn-ondevice-addons-to-device-addons.ts';
import { rnRemoveBuiltInOndeviceAddons } from './rn-remove-built-in-ondevice-addons.ts';

const mocks = vi.hoisted(() => ({
  existsSyncOverride: null as null | ((p: string) => boolean),
}));

// Restored after each test so Vitest can still write inline snapshots to the real test file.
vi.mock('node:fs/promises', { spy: true });

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    existsSync: (p: Parameters<typeof actual.existsSync>[0]) =>
      mocks.existsSyncOverride != null ? mocks.existsSyncOverride(String(p)) : actual.existsSync(p),
  };
});

// The config directory is globbed, and globby walks the real disk unless it is handed memfs.
vi.mock('globby', async (importOriginal) => {
  const { globby } = await importOriginal<typeof import('globby')>();
  return {
    globby: (patterns: string, options: object) =>
      globby(patterns, { ...options, fs: memfs.fs as never }),
  };
});

vi.mock('storybook/internal/common', async (importOriginal) => {
  const mod = await importOriginal<typeof import('storybook/internal/common')>();
  return {
    ...mod,
    findConfigFile: vi.fn(() => undefined),
    loadMainConfig: vi.fn(),
  };
});

const makePackageManager = (allDeps: Record<string, string>) =>
  ({
    getAllDependencies: () => allDeps,
    removeDependencies: vi.fn(),
  }) as unknown as JsPackageManager;

const rnDir = join(process.cwd(), '.rnstorybook');
const rnMainPath = join(rnDir, 'main.ts');
const rnPreviewPath = join(rnDir, 'preview.tsx');

const mainConfig = (deviceAddons: unknown[], extra: Partial<StorybookConfigRaw> = {}) =>
  ({
    stories: ['../components/**/*.stories.?(ts|tsx|js|jsx)'],
    deviceAddons,
    ...extra,
  }) as StorybookConfigRaw;

const seedMain = (deviceAddons: unknown[], field = 'deviceAddons') => {
  vol.fromJSON({
    [rnMainPath]: `export default { ${field}: ${JSON.stringify(deviceAddons)} };`,
  });
  return deviceAddons;
};

const check = (
  packageManager: JsPackageManager,
  config: StorybookConfigRaw,
  options: Partial<Parameters<typeof checkFix>[1]> = {}
) =>
  checkFix(rnRemoveBuiltInOndeviceAddons, {
    packageManager,
    mainConfig: config,
    mainConfigPath: rnMainPath,
    configDir: rnDir,
    storybookVersion: '11.0.0',
    storiesPaths: [],
    ...options,
  });

describe('rn-remove-built-in-ondevice-addons', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.existsSyncOverride = () => false;
    vi.mocked(storybookCommon.findConfigFile).mockImplementation((prefix, dir) =>
      String(dir) === rnDir ? (prefix === 'main' ? rnMainPath : null) : null
    );
    vi.mocked(storybookCommon.loadMainConfig).mockReset();
    vol.reset();
    vi.mocked(readFile).mockImplementation(
      memfs.fs.promises.readFile as unknown as typeof readFile
    );
    vi.mocked(writeFile).mockImplementation(
      memfs.fs.promises.writeFile as unknown as typeof writeFile
    );
  });

  afterEach(() => {
    vi.mocked(readFile).mockRestore();
    vi.mocked(writeFile).mockRestore();
  });

  describe('check', () => {
    it.each([
      ['not installed', undefined],
      ['10', '^10.6.2'],
      ['an 11 prerelease without the built-in addons', '^11.0.0-next.4'],
      ['a dist-tag', 'next'],
      ['a workspace link', 'workspace:*'],
    ])('returns null when `@storybook/react-native` is %s', async (_label, version) => {
      const packageManager = makePackageManager({
        ...(version ? { '@storybook/react-native': version } : {}),
        '@storybook/addon-ondevice-controls': '^10.6.2',
      });

      const result = await check(
        packageManager,
        mainConfig(seedMain(['@storybook/addon-ondevice-controls']))
      );

      expect(result).toBeNull();
    });

    it('returns null when nothing built in is listed or installed', async () => {
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-notes': '^11.0.0',
      });

      const result = await check(
        packageManager,
        mainConfig(seedMain(['@storybook/addon-ondevice-notes']))
      );

      expect(result).toBeNull();
    });

    it('finds the built-in addons in string, object and path form', async () => {
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0-next.5',
        '@storybook/addon-ondevice-actions': '^10.6.2',
        '@storybook/addon-ondevice-controls': '^10.6.2',
        '@storybook/addon-ondevice-notes': '^10.6.2',
      });

      const result = await check(
        packageManager,
        mainConfig(
          seedMain([
            '@storybook/addon-ondevice-notes',
            { name: '@storybook/addon-ondevice-controls', options: {} },
            '/repo/node_modules/@storybook/addon-ondevice-backgrounds/dist/index.js',
            '@storybook/addon-ondevice-actions',
          ])
        )
      );

      expect(result).toEqual({
        targets: [{ mainConfigPath: rnMainPath }],
        dependencies: ['@storybook/addon-ondevice-actions', '@storybook/addon-ondevice-controls'],
        importedDependencies: [],
        unremovableAddons: [],
      });
    });

    it('finds built-in addons still under `addons`, before they are renamed to `deviceAddons`', async () => {
      const packageManager = makePackageManager({ '@storybook/react-native': '^11.0.0' });

      const result = await check(packageManager, {
        stories: [],
        addons: seedMain(['@storybook/addon-ondevice-controls'], 'addons') as string[],
      });

      expect(result?.targets).toEqual([{ mainConfigPath: rnMainPath }]);
    });

    it('finds the main config next to `mainConfigPath` when there is no `configDir`', async () => {
      const packageManager = makePackageManager({ '@storybook/react-native': '^11.0.0' });

      const result = await check(
        packageManager,
        mainConfig(seedMain(['@storybook/addon-ondevice-controls'])),
        { configDir: undefined }
      );

      expect(result?.targets).toEqual([{ mainConfigPath: rnMainPath }]);
    });

    it('uninstalls built-in addons that are installed but no longer listed', async () => {
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-actions': '^11.0.0',
      });

      const result = await check(packageManager, mainConfig(seedMain([])));

      expect(result).toEqual({
        targets: [],
        dependencies: ['@storybook/addon-ondevice-actions'],
        importedDependencies: [],
        unremovableAddons: [],
      });
    });

    it('ignores an entry that is neither a string nor an object with a name', async () => {
      const packageManager = makePackageManager({ '@storybook/react-native': '^11.0.0' });
      vol.fromJSON({
        [rnMainPath]: `export default { deviceAddons: [process.env.NOTES ? '@storybook/addon-ondevice-notes' : null, '@storybook/addon-ondevice-controls'] };`,
      });

      const result = await check(
        packageManager,
        mainConfig([null, '@storybook/addon-ondevice-controls'])
      );

      expect(result?.targets).toEqual([{ mainConfigPath: rnMainPath }]);
    });

    it('keeps an addon package that the preview still imports', async () => {
      vi.mocked(storybookCommon.findConfigFile).mockImplementation((prefix, dir) => {
        if (String(dir) !== rnDir) {
          return null;
        }
        return prefix === 'main' ? rnMainPath : prefix === 'preview' ? rnPreviewPath : null;
      });
      const deviceAddons = seedMain([
        '@storybook/addon-ondevice-backgrounds',
        '@storybook/addon-ondevice-controls',
      ]);
      vol.fromJSON({
        [rnPreviewPath]: `import { withBackgrounds } from '@storybook/addon-ondevice-backgrounds';\nexport default { decorators: [withBackgrounds] };`,
      });
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-backgrounds': '^10.6.2',
        '@storybook/addon-ondevice-controls': '^10.6.2',
      });

      const result = await check(packageManager, mainConfig(deviceAddons));

      expect(result).toEqual({
        targets: [{ mainConfigPath: rnMainPath }],
        dependencies: ['@storybook/addon-ondevice-controls'],
        importedDependencies: ['@storybook/addon-ondevice-backgrounds'],
        unremovableAddons: [],
      });
    });

    it('keeps an addon package that a story or another config file imports', async () => {
      const storyPath = join(process.cwd(), 'components', 'Button.stories.tsx');
      const deviceAddons = seedMain([
        '@storybook/addon-ondevice-actions',
        '@storybook/addon-ondevice-backgrounds',
        '@storybook/addon-ondevice-controls',
      ]);
      vol.fromJSON({
        [storyPath]: `import { action } from '@storybook/addon-ondevice-actions';`,
        [join(rnDir, 'decorators.tsx')]:
          `export { withBackgrounds } from '@storybook/addon-ondevice-backgrounds';`,
        [join(rnDir, 'storybook.requires.ts')]:
          `import '@storybook/addon-ondevice-controls/register';`,
      });
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-actions': '^10.6.2',
        '@storybook/addon-ondevice-backgrounds': '^10.6.2',
        '@storybook/addon-ondevice-controls': '^10.6.2',
      });

      const result = await check(packageManager, mainConfig(deviceAddons), {
        storiesPaths: [storyPath],
      });

      expect(result).toMatchObject({
        dependencies: ['@storybook/addon-ondevice-controls'],
        importedDependencies: [
          '@storybook/addon-ondevice-actions',
          '@storybook/addon-ondevice-backgrounds',
        ],
      });
    });

    it('keeps the package of an addon that the config lists through a spread', async () => {
      vol.fromJSON({
        [rnMainPath]: `import { shared } from './shared';\nexport default { deviceAddons: [...shared, '@storybook/addon-ondevice-actions'] };`,
      });
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-actions': '^10.6.2',
        '@storybook/addon-ondevice-controls': '^10.6.2',
      });

      const result = await check(
        packageManager,
        mainConfig(['@storybook/addon-ondevice-controls', '@storybook/addon-ondevice-actions'])
      );

      expect(result).toEqual({
        targets: [{ mainConfigPath: rnMainPath }],
        dependencies: ['@storybook/addon-ondevice-actions'],
        importedDependencies: [],
        unremovableAddons: ['@storybook/addon-ondevice-controls'],
      });
    });

    it('keeps the package of an addon listed both through a spread and as a plain entry', async () => {
      vol.fromJSON({
        [rnMainPath]: `const shared = ['@storybook/addon-ondevice-controls'];\nexport default { deviceAddons: [...shared, '@storybook/addon-ondevice-controls'] };`,
      });
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-controls': '^10.6.2',
      });

      const result = await check(
        packageManager,
        mainConfig(['@storybook/addon-ondevice-controls', '@storybook/addon-ondevice-controls'])
      );

      expect(result).toEqual({
        targets: [{ mainConfigPath: rnMainPath }],
        dependencies: [],
        importedDependencies: [],
        unremovableAddons: ['@storybook/addon-ondevice-controls'],
      });
    });

    it('does not read an object entry whose name a spread can replace', async () => {
      vol.fromJSON({
        [rnMainPath]: `import { notes } from './notes';\nexport default { deviceAddons: [{ name: '@storybook/addon-ondevice-controls', ...notes }] };`,
      });
      const packageManager = makePackageManager({ '@storybook/react-native': '^11.0.0' });

      const result = await check(
        packageManager,
        mainConfig([{ name: '@storybook/addon-ondevice-notes' }])
      );

      expect(result).toBeNull();
    });

    it('returns null when the only addons left are ones it cannot remove', async () => {
      vi.mocked(storybookCommon.findConfigFile).mockImplementation((prefix, dir) => {
        if (String(dir) !== rnDir) {
          return null;
        }
        return prefix === 'main' ? rnMainPath : prefix === 'preview' ? rnPreviewPath : null;
      });
      vol.fromJSON({
        [rnMainPath]: `import { shared } from './shared';\nexport default { deviceAddons: [...shared] };`,
        [rnPreviewPath]: `import { withBackgrounds } from '@storybook/addon-ondevice-backgrounds';`,
      });
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-backgrounds': '^10.6.2',
        '@storybook/addon-ondevice-controls': '^10.6.2',
      });

      const result = await check(
        packageManager,
        mainConfig(['@storybook/addon-ondevice-controls'])
      );

      expect(result).toBeNull();
    });

    it('ignores a web `.storybook/main.ts` and checks the paired `.rnstorybook/main.ts`', async () => {
      mocks.existsSyncOverride = (p) => p.includes('.rnstorybook');
      const webMainPath = join(process.cwd(), '.storybook', 'main.ts');
      vi.mocked(storybookCommon.findConfigFile).mockImplementation((prefix, dir) => {
        if (prefix !== 'main') {
          return null;
        }
        return String(dir).endsWith('.rnstorybook') ? rnMainPath : webMainPath;
      });
      vi.mocked(storybookCommon.loadMainConfig).mockResolvedValue(
        mainConfig(seedMain(['@storybook/addon-ondevice-controls']))
      );
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-controls': '^10.6.2',
      });

      const result = await check(
        packageManager,
        {
          stories: [],
          framework: '@storybook/react-native-web-vite',
          addons: ['@storybook/addon-docs'],
        },
        { configDir: '.storybook', mainConfigPath: webMainPath }
      );

      expect(result).toEqual({
        targets: [{ mainConfigPath: rnMainPath }],
        dependencies: ['@storybook/addon-ondevice-controls'],
        importedDependencies: [],
        unremovableAddons: [],
      });
      expect(storybookCommon.loadMainConfig).toHaveBeenCalledWith({ configDir: rnDir });
    });

    it('keeps an addon package that a story of the paired `.rnstorybook/main.ts` imports', async () => {
      mocks.existsSyncOverride = (p) => p.includes('.rnstorybook');
      const webMainPath = join(process.cwd(), '.storybook', 'main.ts');
      vi.mocked(storybookCommon.findConfigFile).mockImplementation((prefix, dir) => {
        if (prefix !== 'main') {
          return null;
        }
        return String(dir).endsWith('.rnstorybook') ? rnMainPath : webMainPath;
      });
      vi.mocked(storybookCommon.loadMainConfig).mockResolvedValue(
        mainConfig(seedMain(['@storybook/addon-ondevice-backgrounds']), {
          stories: ['../native/**/*.stories.tsx'],
        })
      );
      vol.fromJSON({
        [join(process.cwd(), 'native', 'Button.stories.tsx')]:
          `import { withBackgrounds } from '@storybook/addon-ondevice-backgrounds';`,
      });
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-backgrounds': '^10.6.2',
      });

      const result = await check(
        packageManager,
        { stories: [], framework: '@storybook/react-native-web-vite' },
        { configDir: '.storybook', mainConfigPath: webMainPath }
      );

      expect(result).toEqual({
        targets: [{ mainConfigPath: rnMainPath }],
        dependencies: [],
        importedDependencies: ['@storybook/addon-ondevice-backgrounds'],
        unremovableAddons: [],
      });
    });

    it('returns null without a React Native main config, even with the packages installed', async () => {
      const webMainPath = join(process.cwd(), '.storybook', 'main.ts');
      vi.mocked(storybookCommon.findConfigFile).mockImplementation((prefix) =>
        prefix === 'main' ? webMainPath : null
      );
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-controls': '^10.6.2',
      });

      const result = await check(
        packageManager,
        { stories: [], framework: '@storybook/react-native-web-vite' },
        { configDir: '.storybook', mainConfigPath: webMainPath }
      );

      expect(result).toBeNull();
    });
  });

  describe('prompt', () => {
    it('describes the change when there is no check result', () => {
      expect(rnRemoveBuiltInOndeviceAddons.prompt()).toMatchInlineSnapshot(
        `"Actions, Backgrounds and Controls are built into \`@storybook/react-native\`. Removing their on-device addons from your React Native Storybook config."`
      );
    });

    it('names the packages it keeps and the addons it cannot remove', () => {
      expect(
        rnRemoveBuiltInOndeviceAddons.prompt({
          targets: [],
          dependencies: ['@storybook/addon-ondevice-actions'],
          importedDependencies: ['@storybook/addon-ondevice-backgrounds'],
          unremovableAddons: ['@storybook/addon-ondevice-controls'],
        })
      ).toMatchInlineSnapshot(`
        "Actions, Backgrounds and Controls are built into \`@storybook/react-native\`. Removing their on-device addons from your React Native Storybook config and uninstalling them.

        Keeping \`@storybook/addon-ondevice-backgrounds\` because your project still imports it. Remove that import (for example \`withBackgrounds\`, which no longer does anything) and uninstall the package.

        Leaving \`@storybook/addon-ondevice-controls\` in your config, because it is not listed there as a plain entry (it may come from a spread, a condition or an imported value). Remove it by hand and uninstall the package."
      `);
    });
  });

  describe('run', () => {
    const mainPath = '/project/.rnstorybook/main.ts';
    const runOptions = {
      mainConfigPath: mainPath,
      mainConfig: {} as StorybookConfigRaw,
      configDir: '/project/.rnstorybook',
      storybookVersion: '11.0.0',
      storiesPaths: [],
    };
    const result = (dependencies: string[] = []) => ({
      targets: [{ mainConfigPath: mainPath }],
      dependencies,
      importedDependencies: [],
      unremovableAddons: [],
    });

    it('removes the built-in addons from the config and uninstalls their packages', async () => {
      vol.fromJSON({
        [mainPath]: [
          `import type { StorybookConfig } from '@storybook/react-native';`,
          ``,
          `const main: StorybookConfig = {`,
          `  stories: ['../components/**/*.stories.?(ts|tsx|js|jsx)'],`,
          `  deviceAddons: [`,
          `    '@storybook/addon-ondevice-controls',`,
          `    '@storybook/addon-ondevice-notes',`,
          `    { name: '@storybook/addon-ondevice-backgrounds' },`,
          `    '/repo/node_modules/@storybook/addon-ondevice-actions/dist/index.js',`,
          `  ],`,
          `};`,
          ``,
          `export default main;`,
          ``,
        ].join('\n'),
      });
      const packageManager = makePackageManager({});

      await runFix(rnRemoveBuiltInOndeviceAddons, {
        ...runOptions,
        packageManager,
        result: result(['@storybook/addon-ondevice-actions', '@storybook/addon-ondevice-controls']),
      });

      expect(vol.toJSON()[mainPath]).toMatchInlineSnapshot(`
        "import type { StorybookConfig } from '@storybook/react-native';

        const main: StorybookConfig = {
          stories: ['../components/**/*.stories.?(ts|tsx|js|jsx)'],
          deviceAddons: [
            '@storybook/addon-ondevice-notes',
          ],
        };

        export default main;
        "
      `);
      expect(packageManager.removeDependencies).toHaveBeenCalledWith([
        '@storybook/addon-ondevice-actions',
        '@storybook/addon-ondevice-controls',
      ]);
    });

    it('removes them from `addons` too', async () => {
      vol.fromJSON({
        [mainPath]: `export default { addons: ['@storybook/addon-ondevice-actions', '@storybook/addon-ondevice-notes'] };`,
      });
      const packageManager = makePackageManager({});

      await runFix(rnRemoveBuiltInOndeviceAddons, {
        ...runOptions,
        packageManager,
        result: result(),
      });

      expect(vol.toJSON()[mainPath]).toMatchInlineSnapshot(
        `"export default { addons: ['@storybook/addon-ondevice-notes'] };"`
      );
      expect(packageManager.removeDependencies).not.toHaveBeenCalled();
    });

    it('leaves entries it cannot read, such as a spread, where they are', async () => {
      vol.fromJSON({
        [mainPath]: `import { shared } from './shared';\nexport default { deviceAddons: [...shared, '@storybook/addon-ondevice-actions', condition && '@storybook/addon-ondevice-controls', { name: '@storybook/addon-ondevice-backgrounds', ...custom }] };`,
      });

      await runFix(rnRemoveBuiltInOndeviceAddons, {
        ...runOptions,
        packageManager: makePackageManager({}),
        result: result(),
      });

      expect(vol.toJSON()[mainPath]).toMatchInlineSnapshot(`
        "import { shared } from './shared';
        export default { deviceAddons: [...shared, condition && '@storybook/addon-ondevice-controls', { name: '@storybook/addon-ondevice-backgrounds', ...custom }] };"
      `);
    });

    it('removes an entry held in a local constant or with imported options', async () => {
      vol.fromJSON({
        [mainPath]: [
          `import { opts } from './opts';`,
          `const ACTIONS = '@storybook/addon-ondevice-actions';`,
          `export default { deviceAddons: [ACTIONS, { name: '@storybook/addon-ondevice-controls', options: opts }, '@storybook/addon-ondevice-notes'] };`,
        ].join('\n'),
      });

      await runFix(rnRemoveBuiltInOndeviceAddons, {
        ...runOptions,
        packageManager: makePackageManager({}),
        result: result(),
      });

      expect(vol.toJSON()[mainPath]).toMatchInlineSnapshot(`
        "import { opts } from './opts';
        const ACTIONS = '@storybook/addon-ondevice-actions';
        export default { deviceAddons: ['@storybook/addon-ondevice-notes'] };"
      `);
    });

    it('works with `rn-ondevice-addons-to-device-addons` in the same run', async () => {
      vol.fromJSON({
        [mainPath]: `export default { addons: ['@storybook/addon-ondevice-controls', '@storybook/addon-ondevice-notes'] };`,
      });

      const outcomes = await applyFixes({ ...runOptions, packageManager: makePackageManager({}) }, [
        {
          fix: rnOndeviceAddonsToDeviceAddons,
          result: { targets: [{ mainConfigPath: mainPath }] },
        },
        { fix: rnRemoveBuiltInOndeviceAddons, result: result() },
      ]);

      expect([...outcomes.values()].map((outcome) => outcome.status)).toEqual([
        'succeeded',
        'succeeded',
      ]);
      expect(vol.toJSON()[mainPath]).toMatchInlineSnapshot(
        `"export default { deviceAddons: ['@storybook/addon-ondevice-notes'] };"`
      );
    });
  });
});
