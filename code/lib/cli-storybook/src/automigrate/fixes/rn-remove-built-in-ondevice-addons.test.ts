import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';
import * as storybookCommon from 'storybook/internal/common';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import * as memfs from 'memfs';
import { vol } from 'memfs';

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

const check = (
  packageManager: JsPackageManager,
  config: StorybookConfigRaw,
  options: { configDir?: string; mainConfigPath?: string } = {}
) =>
  checkFix(rnRemoveBuiltInOndeviceAddons, {
    packageManager,
    mainConfig: config,
    mainConfigPath: options.mainConfigPath ?? rnMainPath,
    configDir: options.configDir ?? rnDir,
    storybookVersion: '11.0.0',
    storiesPaths: [],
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
        mainConfig(['@storybook/addon-ondevice-controls'])
      );

      expect(result).toBeNull();
    });

    it('returns null when nothing built in is listed or installed', async () => {
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-notes': '^11.0.0',
      });

      const result = await check(packageManager, mainConfig(['@storybook/addon-ondevice-notes']));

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
        mainConfig([
          '@storybook/addon-ondevice-notes',
          { name: '@storybook/addon-ondevice-controls', options: {} },
          '/repo/node_modules/@storybook/addon-ondevice-backgrounds/dist/index.js',
          '@storybook/addon-ondevice-actions',
        ])
      );

      expect(result).toEqual({
        targets: [
          {
            mainConfigPath: rnMainPath,
            addons: [
              '@storybook/addon-ondevice-controls',
              '@storybook/addon-ondevice-backgrounds',
              '@storybook/addon-ondevice-actions',
            ],
          },
        ],
        dependencies: ['@storybook/addon-ondevice-actions', '@storybook/addon-ondevice-controls'],
        keptDependencies: [],
      });
    });

    it('finds built-in addons still under `addons`, before they are renamed to `deviceAddons`', async () => {
      const packageManager = makePackageManager({ '@storybook/react-native': '^11.0.0' });

      const result = await check(packageManager, {
        stories: [],
        addons: ['@storybook/addon-ondevice-controls'],
      });

      expect(result?.targets).toEqual([
        { mainConfigPath: rnMainPath, addons: ['@storybook/addon-ondevice-controls'] },
      ]);
    });

    it('uninstalls built-in addons that are installed but no longer listed', async () => {
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-actions': '^11.0.0',
      });

      const result = await check(packageManager, mainConfig([]));

      expect(result).toEqual({
        targets: [],
        dependencies: ['@storybook/addon-ondevice-actions'],
        keptDependencies: [],
      });
    });

    it('keeps an addon package that the preview still imports', async () => {
      vi.mocked(storybookCommon.findConfigFile).mockImplementation((prefix, dir) => {
        if (String(dir) !== rnDir) {
          return null;
        }
        return prefix === 'main' ? rnMainPath : prefix === 'preview' ? rnPreviewPath : null;
      });
      vol.fromJSON({
        [rnPreviewPath]: `import { withBackgrounds } from '@storybook/addon-ondevice-backgrounds';\nexport default { decorators: [withBackgrounds] };`,
      });
      const packageManager = makePackageManager({
        '@storybook/react-native': '^11.0.0',
        '@storybook/addon-ondevice-backgrounds': '^10.6.2',
        '@storybook/addon-ondevice-controls': '^10.6.2',
      });

      const result = await check(
        packageManager,
        mainConfig(['@storybook/addon-ondevice-backgrounds', '@storybook/addon-ondevice-controls'])
      );

      expect(result).toEqual({
        targets: [
          {
            mainConfigPath: rnMainPath,
            addons: ['@storybook/addon-ondevice-backgrounds', '@storybook/addon-ondevice-controls'],
          },
        ],
        dependencies: ['@storybook/addon-ondevice-controls'],
        keptDependencies: ['@storybook/addon-ondevice-backgrounds'],
      });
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
        mainConfig(['@storybook/addon-ondevice-controls'])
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
        targets: [{ mainConfigPath: rnMainPath, addons: ['@storybook/addon-ondevice-controls'] }],
        dependencies: ['@storybook/addon-ondevice-controls'],
        keptDependencies: [],
      });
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
    it('names the packages a preview still imports', () => {
      expect(
        rnRemoveBuiltInOndeviceAddons.prompt({
          targets: [],
          dependencies: ['@storybook/addon-ondevice-controls'],
          keptDependencies: ['@storybook/addon-ondevice-backgrounds'],
        })
      ).toMatchInlineSnapshot(`
        "Actions, Backgrounds and Controls are built into \`@storybook/react-native\`. Removing their on-device addons from your React Native Storybook config and uninstalling them.

        Keeping \`@storybook/addon-ondevice-backgrounds\` because your preview still imports it. Remove that import (for example \`withBackgrounds\`, which no longer does anything) and uninstall the package."
      `);
    });
  });

  describe('run', () => {
    const runOptions = {
      mainConfigPath: '/project/.rnstorybook/main.ts',
      mainConfig: {} as StorybookConfigRaw,
      configDir: '/project/.rnstorybook',
      storybookVersion: '11.0.0',
      storiesPaths: [],
    };

    it('removes the built-in addons from the config and uninstalls their packages', async () => {
      vol.fromJSON({
        '/project/.rnstorybook/main.ts': [
          `import type { StorybookConfig } from '@storybook/react-native';`,
          ``,
          `const main: StorybookConfig = {`,
          `  stories: ['../components/**/*.stories.?(ts|tsx|js|jsx)'],`,
          `  deviceAddons: [`,
          `    '@storybook/addon-ondevice-controls',`,
          `    '@storybook/addon-ondevice-notes',`,
          `    { name: '@storybook/addon-ondevice-backgrounds' },`,
          `    '@storybook/addon-ondevice-actions',`,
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
        result: {
          targets: [
            {
              mainConfigPath: '/project/.rnstorybook/main.ts',
              addons: [
                '@storybook/addon-ondevice-controls',
                '@storybook/addon-ondevice-backgrounds',
                '@storybook/addon-ondevice-actions',
              ],
            },
          ],
          dependencies: ['@storybook/addon-ondevice-actions', '@storybook/addon-ondevice-controls'],
          keptDependencies: ['@storybook/addon-ondevice-backgrounds'],
        },
      });

      expect(vol.toJSON()['/project/.rnstorybook/main.ts']).toMatchInlineSnapshot(`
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
        '/project/.rnstorybook/main.ts': `export default { addons: ['@storybook/addon-ondevice-actions', '@storybook/addon-ondevice-notes'] };`,
      });
      const packageManager = makePackageManager({});

      await runFix(rnRemoveBuiltInOndeviceAddons, {
        ...runOptions,
        packageManager,
        result: {
          targets: [
            {
              mainConfigPath: '/project/.rnstorybook/main.ts',
              addons: ['@storybook/addon-ondevice-actions'],
            },
          ],
          dependencies: [],
          keptDependencies: [],
        },
      });

      expect(vol.toJSON()['/project/.rnstorybook/main.ts']).toMatchInlineSnapshot(
        `"export default { addons: ['@storybook/addon-ondevice-notes'] };"`
      );
      expect(packageManager.removeDependencies).not.toHaveBeenCalled();
    });
    it('works with `rn-ondevice-addons-to-device-addons` in the same run', async () => {
      const mainPath = '/project/.rnstorybook/main.ts';
      vol.fromJSON({
        [mainPath]: `export default { addons: ['@storybook/addon-ondevice-controls', '@storybook/addon-ondevice-notes'] };`,
      });

      const outcomes = await applyFixes({ ...runOptions, packageManager: makePackageManager({}) }, [
        {
          fix: rnOndeviceAddonsToDeviceAddons,
          result: { targets: [{ mainConfigPath: mainPath }] },
        },
        {
          fix: rnRemoveBuiltInOndeviceAddons,
          result: {
            targets: [{ mainConfigPath: mainPath, addons: ['@storybook/addon-ondevice-controls'] }],
            dependencies: [],
            keptDependencies: [],
          },
        },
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
