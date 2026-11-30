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
  }) as unknown as JsPackageManager;

const rnDir = join(process.cwd(), '.rnstorybook');
const rnMainPath = join(rnDir, 'main.ts');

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

      expect(result).toEqual({ targets: [{ mainConfigPath: rnMainPath }] });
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

    it('returns null when the packages are installed but no longer listed', async () => {
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-actions': '^11.0.0',
      });

      const result = await check(packageManager, mainConfig(seedMain([])));

      expect(result).toBeNull();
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
      vol.fromJSON({
        [rnMainPath]: `import { shared } from './shared';\nexport default { deviceAddons: [...shared] };`,
      });
      const packageManager = makePackageManager({ '@storybook/react-native': '^11.0.0' });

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

      expect(result).toEqual({ targets: [{ mainConfigPath: rnMainPath }] });
      expect(storybookCommon.loadMainConfig).toHaveBeenCalledWith({ configDir: rnDir });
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
    it('describes the change', () => {
      expect(rnRemoveBuiltInOndeviceAddons.prompt()).toMatchInlineSnapshot(
        `"Actions, Backgrounds and Controls are built into \`@storybook/react-native\`. Removing their on-device addons from your React Native Storybook config. Their packages are now empty: uninstall them once nothing imports them."`
      );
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
    const result = { targets: [{ mainConfigPath: mainPath }] };

    it('removes the built-in addons from the config', async () => {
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
      await runFix(rnRemoveBuiltInOndeviceAddons, {
        ...runOptions,
        packageManager: makePackageManager({}),
        result,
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
    });

    it('removes them from `addons` too', async () => {
      vol.fromJSON({
        [mainPath]: `export default { addons: ['@storybook/addon-ondevice-actions', '@storybook/addon-ondevice-notes'] };`,
      });
      await runFix(rnRemoveBuiltInOndeviceAddons, {
        ...runOptions,
        packageManager: makePackageManager({}),
        result,
      });

      expect(vol.toJSON()[mainPath]).toMatchInlineSnapshot(
        `"export default { addons: ['@storybook/addon-ondevice-notes'] };"`
      );
    });

    it('leaves entries it cannot read, such as a spread, where they are', async () => {
      vol.fromJSON({
        [mainPath]: `import { shared } from './shared';\nexport default { deviceAddons: [...shared, '@storybook/addon-ondevice-actions', condition && '@storybook/addon-ondevice-controls', { name: '@storybook/addon-ondevice-backgrounds', ...custom }] };`,
      });

      await runFix(rnRemoveBuiltInOndeviceAddons, {
        ...runOptions,
        packageManager: makePackageManager({}),
        result,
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
        result,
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
        { fix: rnRemoveBuiltInOndeviceAddons, result },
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
