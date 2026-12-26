import path, { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath, pathToFileURL, resolve } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

import { join as patheJoin } from 'pathe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import * as resolveUtils from '../shared/utils/module.ts';
import { CommonJsGlobalInEsmError } from 'storybook/internal/server-errors';

import { getPresets, loadPreset, resolveAddonName } from './presets.ts';

function wrapPreset(basePresets: any): { babel: Function; webpack: Function } {
  return {
    babel: async (config: any, args: any) => basePresets.apply('babel', config, args),
    webpack: async (config: any, args: any) => basePresets.apply('webpack', config, args),
  };
}

vi.mock('storybook/internal/node-logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../shared/utils/module', () => ({
  importModule: vi.fn(),
  safeResolveModule: vi.fn(),
}));

const mockedResolveUtils = vi.mocked(resolveUtils);

const KNOWN_FILES = [
  '@storybook/react',
  'storybook/actions/manager',
  './local/preset',
  './local/addons',
  '/absolute/preset',
  '/absolute/addons',
  '@storybook/addon-docs',
  '@storybook/addon-cool',
  '@storybook/addon-docs/preset',
  '@storybook/addon-essentials',
  '@storybook/addon-themes/manager',
  '@storybook/addon-a11y/preview',
  '@storybook/addon-links/manager',
  '@storybook/preset-react-webpack',
  '@storybook/preset-server-webpack',
  'addon-bar/preset.js',
  'addon-bar',
  'addon-baz/register.js',
  'addon-foo/register.js',
];

// Re-applied per test so that cases which swap in a different resolver cannot leak into the rest
// of the file.
beforeEach(() => {
  mockedResolveUtils.safeResolveModule.mockImplementation(({ specifier }) =>
    KNOWN_FILES.includes(specifier) ? specifier : undefined
  );
});

describe('presets', () => {
  it('does not throw when there is no preset file', async () => {
    let presets;

    async function testPresets() {
      // @ts-expect-error (invalid use)
      presets = wrapPreset(await getPresets());
      await presets.webpack();
      await presets.babel();
    }

    await expect(testPresets()).resolves.toBeUndefined();

    expect(presets).toBeDefined();
  });
  it('does not throw when presets are empty', async () => {
    // @ts-expect-error (invalid use)
    const presets = wrapPreset(await getPresets([]));

    async function testPresets() {
      await presets.webpack();
      await presets.babel();
    }

    await expect(testPresets()).resolves.toBeUndefined();
  });

  it('does not throw when preset can not be loaded', async () => {
    // @ts-expect-error (invalid use)
    const presets = wrapPreset(await getPresets(['preset-foo']));

    async function testPresets() {
      await presets.webpack();
      await presets.babel();
    }

    await expect(testPresets()).resolves.toBeUndefined();
  });

  it('throws when preset can not be loaded and is critical', async () => {
    // @ts-expect-error (invalid use)
    await expect(getPresets(['preset-foo'], { isCritical: true })).rejects.toThrow();
  });

  describe('when a critical preset uses a CommonJS global', () => {
    beforeEach(() => {
      mockedResolveUtils.importModule.mockImplementation(async () => {
        throw new ReferenceError('__dirname is not defined in ES module scope');
      });
    });

    afterEach(() => {
      mockedResolveUtils.importModule.mockReset();
    });

    it('categorizes the error', async () => {
      const error = await getPresets(['./.storybook/main.ts'], {
        isCritical: true,
      } as any).catch((e: unknown) => e as Error);
      expect(error).toBeInstanceOf(CommonJsGlobalInEsmError);
    });
  });

  describe('when a nested critical preset uses a CommonJS global', () => {
    beforeEach(() => {
      mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
        if (path === './.storybook/main.ts') {
          return { presets: ['./addon-preset'] };
        }
        if (path === './addon-preset') {
          throw new ReferenceError('require is not defined in ES module scope');
        }
        throw new Error(`Could not resolve ${path}`);
      });
    });

    afterEach(() => {
      mockedResolveUtils.importModule.mockReset();
    });

    it('preserves the nested error and source', async () => {
      const error = await getPresets(['./.storybook/main.ts'], {
        isCritical: true,
      } as any).catch((e: unknown) => e as Error);

      expect(error).toBeInstanceOf(CommonJsGlobalInEsmError);
      expect((error as Error).message).toContain('./addon-preset');
    });
  });

  it('loads a framework preset from the project config directory', async () => {
    mockedResolveUtils.safeResolveModule.mockImplementation(({ specifier, parent }) =>
      specifier === '@storybook/web-components-vite/preset' && parent === '/project/.storybook'
        ? '/project/node_modules/@storybook/web-components-vite/preset.js'
        : undefined
    );
    mockedResolveUtils.importModule.mockResolvedValue({});

    await loadPreset('@storybook/web-components-vite/preset', 0, {
      configDir: '/project/.storybook',
    } as any);

    expect(mockedResolveUtils.importModule).toHaveBeenCalledWith(
      '/project/node_modules/@storybook/web-components-vite/preset.js'
    );
  });

  it('loads and applies presets when they are combined in another preset', async () => {
    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      if (path === 'preset-first') {
        return {
          aProperty: (existing: string[]) => existing.concat('first'),
        };
      }
      if (path === 'preset-second') {
        return {
          aProperty: (existing: string[]) => existing.concat('second'),
        };
      }
      if (path === 'preset-third') {
        return {
          presets: ['sub-preset'],
          aProperty: (existing: string[]) => existing.concat('third'),
        };
      }
      if (path === 'sub-preset') {
        return {
          aProperty: (existing: string[]) => existing.concat('sub-preset-fourth'),
        };
      }
      if (path === 'preset-fifth') {
        return {
          aProperty: (existing: string[]) => existing.concat('fifth'),
        };
      }
      throw new Error(`Could not resolve ${path}`);
    });

    const presets = await getPresets(
      ['preset-first', 'preset-second', 'preset-third', 'preset-fifth'],
      {} as any
    );

    const result = await presets.apply('aProperty', []);

    expect(result).toEqual(['first', 'second', 'sub-preset-fourth', 'third', 'fifth']);
  });

  describe('when a hook uses a CommonJS global', () => {
    beforeEach(() => {
      mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
        if (path === './.storybook/main.ts') {
          return {
            viteFinal: () => {
              throw new ReferenceError('__dirname is not defined');
            },
          };
        }
        throw new Error(`Could not resolve ${path}`);
      });
    });

    afterEach(() => {
      mockedResolveUtils.importModule.mockReset();
    });

    it('categorizes the error with hook context', async () => {
      const presets = await getPresets(['./.storybook/main.ts'], {} as any);

      const error = await presets
        .apply('viteFinal', {})
        .then(() => undefined)
        .catch((e: unknown) => e as Error);
      expect(error).toBeInstanceOf(CommonJsGlobalInEsmError);
      expect(stripVTControlCharacters((error as Error).message)).toMatch(
        /viteFinal hook of .*\.storybook\/main\.ts/
      );
    });
  });

  describe('when a hook throws an unrelated error', () => {
    let original: Error;

    beforeEach(() => {
      original = new Error('boom');
      mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
        if (path === './.storybook/main.ts') {
          return {
            viteFinal: () => {
              throw original;
            },
          };
        }
        throw new Error(`Could not resolve ${path}`);
      });
    });

    afterEach(() => {
      mockedResolveUtils.importModule.mockReset();
    });

    it('rethrows the original error', async () => {
      const presets = await getPresets(['./.storybook/main.ts'], {} as any);

      await expect(presets.apply('viteFinal', {})).rejects.toBe(original);
    });
  });

  it('loads and applies presets when they are declared as a string', async () => {
    const mockPresetFooExtendWebpack = vi.fn();
    const mockPresetBarExtendBabel = vi.fn();

    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      if (path === 'preset-foo') {
        return {
          webpack: mockPresetFooExtendWebpack,
        };
      }
      if (path === 'preset-bar') {
        return {
          babel: mockPresetBarExtendBabel,
        };
      }
      throw new Error(`Could not resolve ${path}`);
    });

    const presets = wrapPreset(await getPresets(['preset-foo', 'preset-bar'], {} as any));

    async function testPresets() {
      await presets.webpack();
      await presets.babel();
    }

    await expect(testPresets()).resolves.toBeUndefined();

    expect(mockPresetFooExtendWebpack).toHaveBeenCalled();
    expect(mockPresetBarExtendBabel).toHaveBeenCalled();
  });

  it('loads and applies presets when they are declared as an object without props', async () => {
    const mockPresetFooExtendWebpack = vi.fn();
    const mockPresetBarExtendBabel = vi.fn();

    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      if (path === 'preset-foo') {
        return {
          webpack: mockPresetFooExtendWebpack,
        };
      }
      if (path === 'preset-bar') {
        return {
          babel: mockPresetBarExtendBabel,
        };
      }
      throw new Error(`Could not resolve ${path}`);
    });

    const presets = wrapPreset(
      await getPresets([{ name: 'preset-foo' }, { name: 'preset-bar' }], {} as any)
    );

    async function testPresets() {
      await presets.webpack();
      await presets.babel();
    }

    await expect(testPresets()).resolves.toBeUndefined();

    expect(mockPresetFooExtendWebpack).toHaveBeenCalled();
    expect(mockPresetBarExtendBabel).toHaveBeenCalled();
  });

  it('loads and applies presets when they are declared as an object with props', async () => {
    const mockPresetFooExtendWebpack = vi.fn();
    const mockPresetBarExtendBabel = vi.fn();

    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      if (path === 'preset-foo') {
        return {
          webpack: mockPresetFooExtendWebpack,
        };
      }
      if (path === 'preset-bar') {
        return {
          babel: mockPresetBarExtendBabel,
        };
      }
      throw new Error(`Could not resolve ${path}`);
    });

    const presets = wrapPreset(
      await getPresets(
        [
          { name: 'preset-foo', options: { foo: 1 } },
          { name: 'preset-bar', options: { bar: 'a' } },
        ],
        {} as any
      )
    );

    async function testPresets() {
      await presets.webpack({});
      await presets.babel({});
    }

    await expect(testPresets()).resolves.toBeUndefined();

    expect(mockPresetFooExtendWebpack).toHaveBeenCalledWith(expect.anything(), {
      foo: 1,
      presetsList: expect.anything(),
      presets: expect.anything(),
    });
    expect(mockPresetBarExtendBabel).toHaveBeenCalledWith(expect.anything(), {
      bar: 'a',
      presetsList: expect.anything(),
      presets: expect.anything(),
    });
  });

  it('loads and applies presets when they are declared as a string and as an object', async () => {
    const mockPresetFooExtendWebpack = vi.fn();
    const mockPresetBarExtendBabel = vi.fn();

    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      if (path === 'preset-foo') {
        return {
          webpack: mockPresetFooExtendWebpack,
        };
      }
      if (path === 'preset-bar') {
        return {
          babel: mockPresetBarExtendBabel,
        };
      }
      throw new Error(`Could not resolve ${path}`);
    });

    const presets = wrapPreset(
      await getPresets(
        [
          'preset-foo',
          {
            name: 'preset-bar',
            options: {
              bar: 'a',
            },
          },
        ],
        {} as any
      )
    );

    async function testPresets() {
      await presets.webpack({});
      await presets.babel({});
    }

    await expect(testPresets()).resolves.toBeUndefined();

    expect(mockPresetFooExtendWebpack).toHaveBeenCalled();
    expect(mockPresetBarExtendBabel).toHaveBeenCalledWith(expect.anything(), {
      bar: 'a',
      presetsList: expect.arrayContaining([
        expect.objectContaining({ name: 'preset-foo' }),
        expect.objectContaining({ name: 'preset-bar' }),
      ]),
      presets: expect.anything(),
    });
  });

  it('applies presets in chain', async () => {
    const mockPresetFooExtendWebpack = vi.fn((...args: any[]) => ({}));
    const mockPresetBarExtendWebpack = vi.fn((...args: any[]) => ({}));

    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      if (path === 'preset-foo') {
        return {
          webpack: mockPresetFooExtendWebpack,
        };
      }
      if (path === 'preset-bar') {
        return {
          webpack: mockPresetBarExtendWebpack,
        };
      }
      throw new Error(`Could not resolve ${path}`);
    });

    const presets = wrapPreset(
      await getPresets(
        [
          'preset-foo',
          {
            name: 'preset-bar',
            options: {
              bar: 'a',
              presetsList: expect.arrayContaining([
                expect.objectContaining({ name: 'preset-foo' }),
                expect.objectContaining({ name: 'preset-bar' }),
              ]),
              presets: expect.anything(),
            },
          },
        ],
        {} as any
      )
    );

    async function testPresets() {
      await presets.webpack();
      await presets.babel();
    }

    await expect(testPresets()).resolves.toBeUndefined();

    expect(mockPresetFooExtendWebpack).toHaveBeenCalled();
    expect(mockPresetBarExtendWebpack).toHaveBeenCalledWith(expect.anything(), {
      bar: 'a',
      presetsList: expect.arrayContaining([
        expect.objectContaining({ name: 'preset-foo' }),
        expect.objectContaining({ name: 'preset-bar' }),
      ]),
      presets: expect.anything(),
    });
  });

  it('allows for presets to export presets array', async () => {
    const input = {};
    const mockPresetBar = vi.fn((...args: any[]) => input);

    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      if (path === 'preset-foo') {
        return {
          presets: ['preset-bar'],
        };
      }
      if (path === 'preset-bar') {
        return {
          bar: mockPresetBar,
        };
      }
      throw new Error(`Could not resolve ${path}`);
    });

    const presets = await getPresets(['preset-foo'], {} as any);

    const output = await presets.apply('bar');

    expect(mockPresetBar).toHaveBeenCalledWith(undefined, expect.any(Object));

    expect(input).toBe(output);
  });

  it('allows for presets to export presets fn', async () => {
    const input = {};
    const storybookOptions = { a: 1 };
    const presetOptions = { b: 2 };
    const mockPresetBar = vi.fn((...args: any[]) => input);
    const mockPresetFoo = vi.fn((...args: any[]) => ['preset-bar']);

    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      if (path === 'preset-foo') {
        return {
          presets: mockPresetFoo,
        };
      }
      if (path === 'preset-bar') {
        return {
          bar: mockPresetBar,
        };
      }
      throw new Error(`Could not resolve ${path}`);
    });

    const presets = await getPresets(
      [{ name: 'preset-foo', options: { b: 2 } }],
      storybookOptions as any
    );

    const output = await presets.apply('bar');

    expect(mockPresetFoo).toHaveBeenCalledWith({ ...storybookOptions, ...presetOptions });
    expect(mockPresetBar).toHaveBeenCalledWith(undefined, expect.any(Object));

    expect(input).toBe(output);
  });

  afterEach(() => {
    vi.resetModules();
  });
});
describe('resolveAddonName', () => {
  it('should resolve packages with metadata (relative path)', () => {
    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      if (path === './local/preset') {
        return {
          presets: [],
        };
      }
      throw new Error(`Could not resolve ${path}`);
    });
    expect(resolveAddonName({} as any, './local/preset', {})).toEqual({
      name: './local/preset',
      type: 'presets',
    });
  });

  it('should resolve packages with metadata (absolute path)', () => {
    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      if (path === '/absolute/preset') {
        return {
          presets: [],
        };
      }
      throw new Error(`Could not resolve ${path}`);
    });
    expect(resolveAddonName({} as any, '/absolute/preset', {})).toEqual({
      name: '/absolute/preset',
      type: 'presets',
    });
  });

  it('should resolve packages without metadata', () => {
    expect(resolveAddonName({} as any, '@storybook/preset-react-webpack', {})).toEqual({
      name: '@storybook/preset-react-webpack',
      type: 'presets',
    });
  });

  it('should resolve presets', () => {
    expect(resolveAddonName({} as any, '@storybook/addon-docs/preset', {})).toEqual({
      name: '@storybook/addon-docs/preset',
      type: 'presets',
    });
  });

  it('should resolve preset packages', () => {
    expect(resolveAddonName({} as any, '@storybook/addon-essentials', {})).toEqual({
      name: '@storybook/addon-essentials',
      type: 'presets',
    });
  });

  describe('given an addon referenced by absolute directory, as getAbsolutePath() produces', () => {
    const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), '__testfixtures__');

    beforeEach(async () => {
      // These cases assert on real resolution, so the file-wide stub of safeResolveModule
      // would defeat them.
      const actual = await vi.importActual<typeof resolveUtils>('../shared/utils/module.ts');
      mockedResolveUtils.safeResolveModule.mockImplementation(actual.safeResolveModule);
    });

    it('resolves entry points declared only in the exports map', () => {
      const addonDir = join(fixtureDir, 'addon-with-exports-map');

      expect(resolveAddonName({} as any, addonDir, {})).toEqual({
        type: 'virtual',
        name: addonDir,
        presets: [{ name: patheJoin(addonDir, 'lib', 'preset.js'), options: {} }],
        managerEntries: [patheJoin(addonDir, 'lib', 'manager.js')],
        previewAnnotations: [patheJoin(addonDir, 'lib', 'preview.js')],
      });
    });

    it('resolves root-level entry points when the package has no exports map', () => {
      const addonDir = join(fixtureDir, 'addon-without-exports-map');

      expect(resolveAddonName({} as any, addonDir, {})).toEqual({
        type: 'virtual',
        name: addonDir,
        presets: [{ name: patheJoin(addonDir, 'preset.js'), options: {} }],
        managerEntries: [patheJoin(addonDir, 'manager.js')],
        previewAnnotations: [patheJoin(addonDir, 'preview.js')],
      });
    });

    it('returns undefined for a directory that holds no addon', () => {
      expect(resolveAddonName({} as any, fixtureDir, {})).toBeUndefined();
    });
  });
});

describe('loadPreset', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'warn');
    mockedResolveUtils.importModule.mockImplementation(async (path: string) => {
      switch (path) {
        case '@storybook/react':
        case '@storybook/preset-server-webpack':
        case '@storybook/addon-docs/preset':
        case 'addon-foo/register.js':
        case '@storybook/addon-cool':
        case 'addon-baz/register.js':
        case '@storybook/addon-links/manager':
          return {};
        case 'addon-bar':
          return {
            addons: ['@storybook/addon-cool'],
            presets: [],
          };
      }
      throw new Error(`Could not resolve ${path}`);
    });
  });

  it('should prepend framework field to list of presets', async () => {
    const loaded = await loadPreset(
      {
        name: '',
        // @ts-expect-error (invalid use)
        type: 'virtual',
        framework: '@storybook/react',
        presets: ['@storybook/preset-server-webpack'],
        addons: ['@storybook/addon-docs/preset'],
      },
      0,
      {}
    );
    expect(loaded).toMatchInlineSnapshot(`
      [
        {
          "name": "@storybook/preset-server-webpack",
          "options": {},
          "preset": {},
        },
        {
          "name": "@storybook/addon-docs/preset",
          "options": {},
          "preset": {},
        },
        {
          "name": {
            "addons": [
              "@storybook/addon-docs/preset",
            ],
            "framework": "@storybook/react",
            "name": "",
            "presets": [
              "@storybook/preset-server-webpack",
            ],
            "type": "virtual",
          },
          "options": {},
          "preset": {
            "framework": "@storybook/react",
          },
        },
      ]
    `);
  });

  it.skip('should resolve all addons & presets in correct order', async () => {
    const loaded = await loadPreset(
      {
        name: '',
        // @ts-expect-error (invalid use)
        type: 'virtual',
        presets: ['@storybook/preset-server-webpack'],
        addons: [
          '@storybook/addon-docs/preset',
          'addon-foo/register.js',
          'addon-bar',
          'addon-baz/register.js',
          '@storybook/addon-links/manager',
        ],
      },
      0,
      {}
    );
    expect(loaded).toEqual([
      {
        name: '@storybook/preset-server-webpack',
        options: {},
        preset: {},
      },
      {
        name: '@storybook/addon-docs/preset',
        options: {},
        preset: {},
      },
      {
        name: 'addon-foo/register.js',
        options: {},
        preset: {
          managerEntries: [normalize('addon-foo/register')],
        },
      },
      {
        name: '@storybook/addon-cool',
        options: {},
        preset: {},
      },
      {
        name: 'addon-bar',
        options: {},
        preset: {},
      },
      {
        name: 'addon-baz/register.js',
        options: {},
        preset: {
          managerEntries: [normalize('addon-baz/register')],
        },
      },
      {
        name: '@storybook/addon-links/manager',
        options: {},
        preset: {
          managerEntries: [normalize('@storybook/addon-links/manager')],
        },
      },
      {
        name: {
          presets: ['@storybook/preset-server-webpack'],
          addons: [
            '@storybook/addon-docs/preset',
            'addon-foo/register.js',
            'addon-bar',
            'addon-baz/register.js',
            '@storybook/addon-links/manager',
          ],
          name: '',
          type: 'virtual',
        },
        options: {},
        preset: {},
      },
    ]);
  });

  it('should warn for addons that are not installed', async () => {
    const loaded = await loadPreset(
      {
        name: '',
        // @ts-expect-error (invalid use)
        type: 'virtual',
        framework: '@storybook/react',
        presets: ['@storybook/preset-server-webpack'],
        addons: ['@storybook/addon-docs/preset', 'uninstalled-addon'],
      },
      0,
      {}
    );
    expect(logger.warn).toHaveBeenCalledWith(
      'Could not resolve addon "uninstalled-addon", skipping. Is it installed?'
    );
    expect(loaded).toMatchInlineSnapshot(`
      [
        {
          "name": "@storybook/preset-server-webpack",
          "options": {},
          "preset": {},
        },
        {
          "name": "@storybook/addon-docs/preset",
          "options": {},
          "preset": {},
        },
        {
          "name": {
            "addons": [
              "@storybook/addon-docs/preset",
              "uninstalled-addon",
            ],
            "framework": "@storybook/react",
            "name": "",
            "presets": [
              "@storybook/preset-server-webpack",
            ],
            "type": "virtual",
          },
          "options": {},
          "preset": {
            "framework": "@storybook/react",
          },
        },
      ]
    `);
  });

  it('should filter out disabledAddons', async () => {
    const loaded = await loadPreset(
      {
        name: '',
        // @ts-expect-error (invalid use)
        type: 'virtual',
        framework: '@storybook/react',
        presets: ['@storybook/preset-server-webpack'],
        addons: ['@storybook/addon-docs', 'addon-bar'],
      },
      0,
      {
        build: {
          test: {
            disabledAddons: ['@storybook/addon-docs'],
          },
        },
      }
    );

    // addon-docs should not be at the top level, but addon-bar and others should be.
    expect(loaded).toMatchInlineSnapshot(`
      [
        {
          "name": "@storybook/preset-server-webpack",
          "options": {},
          "preset": {},
        },
        {
          "name": "@storybook/addon-cool",
          "options": {},
          "preset": {},
        },
        {
          "name": "addon-bar",
          "options": {},
          "preset": {},
        },
        {
          "name": {
            "addons": [
              "@storybook/addon-docs",
              "addon-bar",
            ],
            "framework": "@storybook/react",
            "name": "",
            "presets": [
              "@storybook/preset-server-webpack",
            ],
            "type": "virtual",
          },
          "options": {},
          "preset": {
            "framework": "@storybook/react",
          },
        },
      ]
    `);
  });

  it.each([
    [
      'a Windows path',
      'C:\\project\\node_modules\\@storybook\\addon-docs',
      '@storybook/addon-docs',
    ],
    ['a POSIX path', '/project/node_modules/@storybook/addon-docs', '@storybook/addon-docs'],
    ['a relative path', './local/addons', './local/addons'],
  ])('filters out a disabled addon referenced by %s', async (_, addon, disabledAddon) => {
    mockedResolveUtils.safeResolveModule.mockImplementation(({ specifier }) => specifier);

    const loaded = await loadPreset(
      // @ts-expect-error (invalid use)
      { name: '', type: 'virtual', addons: [addon, 'addon-bar'] },
      0,
      { build: { test: { disabledAddons: [disabledAddon] } } }
    );

    expect(loaded.map(({ name }) => name).slice(0, -1)).toEqual(['addon-bar']);
  });
});

describe('getPresets sequential module loading', () => {
  afterEach(() => {
    mockedResolveUtils.importModule.mockReset();
  });

  it('waits for each preset import to settle before importing the next, so CJS presets can require() ESM entries', async () => {
    const importOrder: string[] = [];
    let resolveFirstPreset: (value: Record<string, never>) => void;
    const firstPresetLoaded = new Promise<Record<string, never>>((resolve) => {
      resolveFirstPreset = resolve;
    });

    mockedResolveUtils.safeResolveModule.mockImplementation(({ specifier }) => specifier);
    mockedResolveUtils.importModule.mockImplementation((path: string) => {
      importOrder.push(path);
      return path === 'preset-first' ? firstPresetLoaded : Promise.resolve({});
    });

    const presetsPromise = getPresets(['preset-first', 'preset-second'], {
      configDir: '/project/.storybook',
    } as any);

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(importOrder).toEqual(['preset-first']);

    resolveFirstPreset!({});
    await presetsPromise;
    expect(importOrder).toEqual(['preset-first', 'preset-second']);
  });
});
