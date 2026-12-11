import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeConfig } from 'vitest/config';
import type { InlineConfig } from 'vitest/node';

import { validateConfigurationFiles, versions } from 'storybook/internal/common';
import { StoryIndexGenerator, experimental_loadStorybook } from 'storybook/internal/core-server';
import { isTelemetryModuleEnabled } from 'storybook/internal/telemetry';

import { storybookTest } from './index.ts';

const REPO_ROOT = '/repo';
const PACKAGE_ROOT = '/repo/apps/storybook';
const CONFIG_DIR = '/repo/apps/storybook/.storybook';

vi.mock('storybook/internal/common', { spy: true });
vi.mock('storybook/internal/core-server', { spy: true });
vi.mock('storybook/internal/telemetry', { spy: true });
vi.mock('node:os', { spy: true });

const presetApply = vi.fn();

beforeEach(() => {
  vi.stubEnv('VITEST', 'true');

  presetApply.mockImplementation(async (key: string, fallback?: unknown) => {
    switch (key) {
      case 'stories':
        return ['../stories/**/*.stories.tsx'];
      case 'framework':
        return { name: '@storybook/react-vite' };
      // Mirrors a project without its own `viteFinal`: the common config is returned untouched,
      // so the root the plugin proposes is the root it ends up returning.
      case 'viteFinal':
        return fallback;
      case 'core':
        return { disableTelemetry: true };
      default:
        return fallback;
    }
  });

  vi.mocked(experimental_loadStorybook).mockResolvedValue({
    presets: { apply: presetApply },
  } as unknown as Awaited<ReturnType<typeof experimental_loadStorybook>>);
  vi.mocked(StoryIndexGenerator.findMatchingFilesForSpecifiers).mockResolvedValue([]);
  vi.mocked(validateConfigurationFiles).mockResolvedValue(undefined as never);
  vi.mocked(isTelemetryModuleEnabled).mockReturnValue(false);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Runs the plugin's `config` hook the way Vitest does, and returns the config it contributes. */
async function getPluginConfig(invokingRoot: string, inputTestConfig?: InlineConfig) {
  const plugins = await storybookTest({ configDir: CONFIG_DIR });
  const plugin = plugins.find((p) => p.name === 'vite-plugin-storybook-test')!;

  const configHook = plugin.config!;
  const handler = typeof configHook === 'function' ? configHook : configHook.handler;

  const config = await handler.call(
    {
      meta: { rollupVersion: '4.0.0', viteVersion: '7.0.0' },
      debug: () => {},
      info: () => {},
      warn: () => {},
      error: (message: unknown): never => {
        throw new Error(String(message));
      },
    },
    { root: invokingRoot, test: inputTestConfig },
    { command: 'serve', mode: 'development' }
  );

  if (!config || !config.test) {
    throw new Error('The plugin config hook returned no test config');
  }

  return { root: config.root, test: config.test, plugin };
}

describe('storybook version', () => {
  it('refuses to start with a storybook package of another major', async () => {
    const installedVersions: Record<string, string> = versions;
    const coreVersion = installedVersions.storybook;
    installedVersions.storybook = '1.0.0';

    try {
      await expect(storybookTest({ configDir: CONFIG_DIR })).rejects.toThrow(
        'is not compatible with storybook@1.0.0'
      );
      expect(experimental_loadStorybook).not.toHaveBeenCalled();
    } finally {
      installedVersions.storybook = coreVersion;
    }
  });
});

describe('story test patterns', () => {
  // The plugin sets the project root itself, so story globs have to be written relative to that
  // root rather than to whichever root Vitest happened to be invoked with. When a Vitest config
  // lives above the package — a monorepo root — the two differ, and globs built against the
  // invoking root resolve outside the project and match no story files at all, silently.
  it('resolves story globs against the root it returns, not the invoking root', async () => {
    const config = await getPluginConfig(REPO_ROOT);

    expect(config.root).toBe(PACKAGE_ROOT);
    expect(config.test.include).toEqual(['stories/**/*.stories.tsx']);
  });

  it('resolves story globs the same way when the invoking root already matches', async () => {
    const config = await getPluginConfig(PACKAGE_ROOT);

    expect(config.root).toBe(PACKAGE_ROOT);
    expect(config.test.include).toEqual(['stories/**/*.stories.tsx']);
  });
});

describe('preview html', () => {
  it('sets the framework options global ahead of the preview head', async () => {
    const applyPreset = presetApply.getMockImplementation()!;
    presetApply.mockImplementation(async (key: string, fallback?: unknown) => {
      switch (key) {
        case 'frameworkOptions':
          return { strictMode: true };
        case 'previewHead':
          return '<meta name="preview-head" />';
        default:
          return applyPreset(key, fallback);
      }
    });

    const plugins = await storybookTest({ configDir: CONFIG_DIR });
    const plugin = plugins.find((p) => p.name === 'vite-plugin-storybook-test')!;
    const transformIndexHtml = plugin.transformIndexHtml as (html: string) => Promise<string>;

    expect(await transformIndexHtml('<html><head></head><body></body></html>')).toBe(
      '<html><head><script>window.FRAMEWORK_OPTIONS = {"strictMode":true};</script><meta name="preview-head" /></head><body></body></html>'
    );
  });
});

describe('internal setup files', () => {
  it('replaces the base setup file with the single browser setup file in browser mode', async () => {
    const { test, plugin } = await getPluginConfig(REPO_ROOT);
    const project = {
      config: {
        browser: { enabled: true },
        setupFiles: ['/repo/my-own-setup.ts', ...(test.setupFiles as string[])],
      },
    };

    await (plugin.configureVitest as (context: unknown) => Promise<void>)({
      vitest: { config: { coverage: { exclude: [] }, reporters: [] } },
      project,
    });

    const resolve = (specifier: string) => fileURLToPath(import.meta.resolve(specifier));
    expect(project.config.setupFiles).toEqual([
      '/repo/my-own-setup.ts',
      resolve('@storybook/addon-vitest/internal/setup-file-browser'),
    ]);
  });

  it.each([
    ['a string', '/repo/my-own-setup.ts'],
    ['an array', ['/repo/my-own-setup.ts']],
  ])("keeps the user's setup file exactly once when it is %s", async (_kind, setupFiles) => {
    const { test } = await getPluginConfig(PACKAGE_ROOT, { setupFiles });

    const merged = mergeConfig({ test: { setupFiles } }, { test });

    expect(merged.test.setupFiles).toEqual([
      '/repo/my-own-setup.ts',
      '@storybook/addon-vitest/internal/setup-file-with-project-annotations',
    ]);
  });
});

describe('story frame size', () => {
  it('starts the frame of each story file at the size of a story without a viewport', async () => {
    const { test } = await getPluginConfig(PACKAGE_ROOT);

    expect(test.browser?.viewport).toEqual({ width: 1200, height: 900 });
  });
});

describe('parallelism', () => {
  interface WorkersConfig {
    watch?: boolean;
    maxWorkers?: number;
    fileParallelism?: boolean;
    browser?: { fileParallelism?: boolean };
    providedOptions?: { maxWorkers?: boolean };
  }

  /** The `maxWorkers` of the project after the plugin configured it, on a machine with 4 cores. */
  const getProjectMaxWorkers = async (vitest: WorkersConfig, project: WorkersConfig) => {
    vi.mocked(availableParallelism).mockReturnValue(4);
    const { plugin } = await getPluginConfig(PACKAGE_ROOT);
    const projectConfig = { setupFiles: [], ...project };
    await (plugin.configureVitest as (context: unknown) => Promise<void>)({
      vitest: { config: { coverage: { exclude: [] }, reporters: [], ...vitest } },
      project: { config: projectConfig },
    });
    return projectConfig.maxWorkers;
  };

  it('runs as many story files in parallel as `vitest run` when Storybook starts Vitest', async () => {
    vi.stubEnv('VITEST_STORYBOOK', 'true');

    // Vitest would run one file at a time here: half of three, because Storybook starts it in
    // watch mode.
    expect(await getProjectMaxWorkers({ watch: true }, {})).toBe(3);
  });

  it('does the same on Vitest 5, which resolves the watch mode default into the config', async () => {
    vi.stubEnv('VITEST_STORYBOOK', 'true');
    const resolved = { maxWorkers: 2, providedOptions: {} };

    expect(await getProjectMaxWorkers({ watch: true, ...resolved }, resolved)).toBe(3);
  });

  it.each<[string, WorkersConfig, WorkersConfig, number | undefined]>([
    ['the project', { watch: true }, { maxWorkers: 2 }, 2],
    ['Vitest', { watch: true, maxWorkers: 2 }, {}, undefined],
    [
      'the project on Vitest 5',
      { watch: true, maxWorkers: 2, providedOptions: {} },
      { maxWorkers: 1, providedOptions: { maxWorkers: true } },
      1,
    ],
  ])('keeps the `maxWorkers` set on %s', async (_where, vitest, project, expected) => {
    vi.stubEnv('VITEST_STORYBOOK', 'true');

    expect(await getProjectMaxWorkers(vitest, project)).toBe(expected);
  });

  it.each<[string, WorkersConfig, WorkersConfig]>([
    // Vitest 5 turns `fileParallelism: false` into `maxWorkers: 1` without recording it as provided.
    [
      'the project',
      { watch: true, maxWorkers: 2, providedOptions: {} },
      { maxWorkers: 1, fileParallelism: false, providedOptions: {} },
    ],
    [
      'Vitest',
      { watch: true, maxWorkers: 1, fileParallelism: false, providedOptions: {} },
      { maxWorkers: 1, providedOptions: {} },
    ],
    [
      'the browser of the project',
      { watch: true, maxWorkers: 2, providedOptions: {} },
      { maxWorkers: 1, browser: { fileParallelism: false }, providedOptions: {} },
    ],
  ])(
    'keeps story files in sequence when `fileParallelism` is off on %s',
    async (_where, vitest, project) => {
      vi.stubEnv('VITEST_STORYBOOK', 'true');

      expect(await getProjectMaxWorkers(vitest, project)).toBe(1);
    }
  );

  it('leaves the parallelism of the Vitest CLI alone', async () => {
    expect(await getProjectMaxWorkers({ watch: true }, {})).toBeUndefined();
    expect(await getProjectMaxWorkers({ watch: false }, {})).toBeUndefined();
  });
});

describe('docs in story tests', () => {
  type ResolveId = (id: string, importer?: string) => string | null;

  const getDocsStub = async (options: { disableAddonDocs?: boolean } = {}) => {
    const plugins = await storybookTest({ configDir: CONFIG_DIR, ...options });
    return plugins.find((p) => p.name === 'storybook:stub-docs-plugin');
  };

  it('replaces the docs addon a project file imports, so its blocks stay out of story tests', async () => {
    const stub = (await getDocsStub())!;
    const resolveId = stub.resolveId as unknown as ResolveId;
    const load = stub.load as unknown as (id: string) => string | null;

    const stubId = resolveId('@storybook/addon-docs', `${CONFIG_DIR}/preview.ts`)!;

    expect(load(stubId)).toContain('export default () => ({})');
    expect(load(stubId)).not.toContain('blocks');
    expect(load(stubId)).not.toContain('@storybook/addon-docs/preview');
  });

  it('leaves the docs addon of a package and its other entries alone', async () => {
    const resolveId = (await getDocsStub())!.resolveId as unknown as ResolveId;

    expect(
      resolveId('@storybook/addon-docs', '/repo/node_modules/@storybook/angular/dist/index.js')
    ).toBeNull();
    expect(resolveId('@storybook/addon-docs/blocks', `${CONFIG_DIR}/preview.ts`)).toBeNull();
  });

  it('loads docs when the project asks for them', async () => {
    expect(await getDocsStub({ disableAddonDocs: false })).toBeUndefined();
  });

  it('aliases preview-only core annotations and renderer docs/argtypes entries to stubs', async () => {
    const plugins = await storybookTest({ configDir: CONFIG_DIR });
    const plugin = plugins.find((p) => p.name === 'vite-plugin-storybook-test')!;
    const config = await (plugin.config as (c: unknown, env: unknown) => Promise<any>)(
      {},
      { mode: 'test' }
    );
    const aliases = config.resolve?.alias as Array<{ find: string; replacement: string }>;
    const finds = aliases.map((entry) => entry.find);

    expect(finds).toContain('storybook/internal/csf/preview-annotations');
    expect(finds).toContain('@storybook/react/entry-preview-argtypes');
    expect(finds).toContain('@storybook/react/entry-preview-docs');
    expect(finds).toContain('@storybook/addon-docs/preview');
  });

  it('drops storybook:optimize-deps-plugin and excludes docs deps from optimizeDeps', async () => {
    vi.mocked(experimental_loadStorybook).mockResolvedValueOnce({
      presets: {
        apply: vi.fn(async (key: string) => {
          if (key === 'viteCorePlugins') {
            return [{ name: 'storybook:optimize-deps-plugin' }, { name: 'keep-me' }];
          }
          if (key === 'optimizeViteDeps') {
            return [
              '/repo/node_modules/storybook/dist/preview/runtime.js',
              '@storybook/addon-docs/blocks',
              '@storybook/addon-a11y > axe-core',
            ];
          }
          if (key === 'stories') return ['../src/**/*.stories.ts'];
          if (key === 'framework') return '@storybook/react-vite';
          if (key === 'viteFinal') return { root: PACKAGE_ROOT, plugins: [] };
          if (key === 'staticDirs') return [];
          if (key === 'features') return {};
          return undefined;
        }),
      },
    } as never);

    const plugins = await storybookTest({ configDir: CONFIG_DIR });
    expect(plugins.map((p) => p.name)).toContain('keep-me');
    expect(plugins.map((p) => p.name)).not.toContain('storybook:optimize-deps-plugin');

    const plugin = plugins.find((p) => p.name === 'vite-plugin-storybook-test')!;
    const config = await (plugin.config as (c: unknown, env: unknown) => Promise<any>)(
      {},
      { mode: 'test' }
    );
    expect(config.optimizeDeps.include).toContain('@storybook/addon-a11y > axe-core');
    expect(config.optimizeDeps.include).not.toContain('@storybook/addon-docs/blocks');
    expect(config.optimizeDeps.include).not.toContain(
      '/repo/node_modules/storybook/dist/preview/runtime.js'
    );
    expect(config.optimizeDeps.exclude).toContain('@storybook/addon-docs');
    expect(config.resolve.alias).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ find: /^storybook\/internal\/instrumenter$/ }),
        expect.objectContaining({ find: /^storybook\/test$/ }),
        expect.objectContaining({
          find: /^storybook\/(?:internal\/)?preview-api$/,
          replacement: 'storybook/internal/preview-api/portable',
        }),
      ])
    );
  });

  it('drops plugin-csf when addon-docs is disabled', async () => {
    const applyPreset = presetApply.getMockImplementation()!;
    presetApply.mockImplementation(async (key: string, fallback?: unknown) => {
      if (key === 'viteFinal') {
        return {
          ...(fallback as Record<string, unknown>),
          plugins: [{ name: 'plugin-csf' }, { name: 'unplugin-csf' }, { name: 'keep-me' }],
        };
      }
      return applyPreset(key, fallback);
    });

    const plugins = await storybookTest({ configDir: CONFIG_DIR });
    const names = plugins.map((p) => p.name);
    expect(names).not.toContain('plugin-csf');
    expect(names).not.toContain('unplugin-csf');
    expect(names).toContain('keep-me');
    expect(experimental_loadStorybook).toHaveBeenCalledWith(
      expect.objectContaining({
        build: {
          test: {
            disabledAddons: ['@storybook/addon-docs', '@storybook/addon-essentials/docs'],
          },
        },
      })
    );
  });
});

describe('browser API permissions', () => {
  interface ApiPermissions {
    allowWrite?: boolean;
    allowExec?: boolean;
  }
  interface ProjectConfig {
    api: ApiPermissions;
    browser?: { enabled: boolean; api?: ApiPermissions };
  }

  const configureVitest = async (inputTestConfig: InlineConfig, projectConfig: ProjectConfig) => {
    const { plugin } = await getPluginConfig(PACKAGE_ROOT, inputTestConfig);
    const project = { config: { setupFiles: [], ...projectConfig } };
    await (plugin.configureVitest as (context: unknown) => Promise<void>)({
      vitest: { config: { coverage: { exclude: [] }, reporters: [] } },
      project,
    });
    return project.config;
  };

  // What Vitest resolves when the server is bound to loopback.
  const loopbackDefaults = (): ApiPermissions => ({ allowWrite: true, allowExec: true });

  it('disallows file writes and command execution from the browser by default', async () => {
    const config = await configureVitest(
      { browser: { enabled: true } },
      { api: loopbackDefaults(), browser: { enabled: true, api: loopbackDefaults() } }
    );

    expect(config.api).toEqual({ allowWrite: false, allowExec: false });
    expect(config.browser?.api).toEqual({ allowWrite: false, allowExec: false });
  });

  it('keeps permissions the user set on api', async () => {
    const config = await configureVitest(
      { browser: { enabled: true }, api: { allowWrite: true } },
      { api: loopbackDefaults(), browser: { enabled: true } }
    );

    expect(config.api).toEqual({ allowWrite: true, allowExec: false });
  });

  it('keeps permissions the user set on browser.api, as Vitest 4 reads them', async () => {
    const config = await configureVitest(
      { browser: { enabled: true, api: { allowExec: true } } } as InlineConfig,
      { api: loopbackDefaults(), browser: { enabled: true, api: loopbackDefaults() } }
    );

    expect(config.api).toEqual({ allowWrite: false, allowExec: true });
    expect(config.browser?.api).toEqual({ allowWrite: false, allowExec: true });
  });

  it('leaves permissions alone when browser mode is disabled', async () => {
    const config = await configureVitest({}, { api: loopbackDefaults() });

    expect(config.api).toEqual(loopbackDefaults());
  });
});
