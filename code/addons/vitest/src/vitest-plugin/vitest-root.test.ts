import { SourceMap } from 'node:module';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { mergeConfig } from 'vitest/config';
import type { InlineConfig } from 'vitest/node';

import { validateConfigurationFiles, versions } from 'storybook/internal/common';
import { experimental_loadStorybook } from 'storybook/internal/core-server';
import { isTelemetryModuleEnabled } from 'storybook/internal/telemetry';

import { viteInjectMockerRuntime } from '../../../../builders/builder-vite/src/plugins/vite-inject-mocker/plugin.ts';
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

  return { root: config.root, test: config.test, optimizeDeps: config.optimizeDeps, plugin };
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

  it('turns a file that matches any story glob into tests, and leaves other modules alone', async () => {
    const applyPreset = presetApply.getMockImplementation()!;
    presetApply.mockImplementation(async (key: string, fallback?: unknown) =>
      key === 'stories'
        ? ['../stories/**/*.stories.tsx', { directory: '../src' }]
        : applyPreset(key, fallback)
    );
    const { plugin } = await getPluginConfig(REPO_ROOT);
    const transform = plugin.transform as (code: string, id: string) => Promise<unknown>;
    const story = `export default { title: 'Button' }; export const Primary = {};`;

    expect(await transform(story, `${PACKAGE_ROOT}/stories/Button.stories.tsx`)).toMatchObject({
      code: expect.stringContaining('_test('),
    });
    expect(await transform(story, `${PACKAGE_ROOT}/src/Card.stories.ts`)).toMatchObject({
      code: expect.stringContaining('_test('),
    });
    expect(await transform(story, `${PACKAGE_ROOT}/src/Button.tsx`)).toBeUndefined();
    expect(await transform(story, `${PACKAGE_ROOT}/lib/Other.stories.tsx`)).toBeUndefined();
  });

  it('reads a glob that starts with a negated group as a glob of its own, as Vitest does for its include', async () => {
    const applyPreset = presetApply.getMockImplementation()!;
    presetApply.mockImplementation(async (key: string, fallback?: unknown) =>
      key === 'stories'
        ? ['../!(internal)/**/*.stories.tsx', '../stories/**/*.stories.tsx']
        : applyPreset(key, fallback)
    );
    const { plugin, test } = await getPluginConfig(REPO_ROOT);
    const transform = plugin.transform as (code: string, id: string) => Promise<unknown>;
    const story = `export default { title: 'Button' }; export const Primary = {};`;

    expect(test.include).toEqual(['!(internal)/**/*.stories.tsx', 'stories/**/*.stories.tsx']);
    expect(await transform(story, `${PACKAGE_ROOT}/src/Button.stories.tsx`)).toMatchObject({
      code: expect.stringContaining('_test('),
    });
    expect(await transform(story, `${PACKAGE_ROOT}/internal/Button.stories.tsx`)).toBeUndefined();
  });
});

describe('component tests', () => {
  const COMPONENT_PATH = `${PACKAGE_ROOT}/src/Badge.tsx`;

  async function transformComponent(code: string, id: string) {
    vi.stubEnv('STORYBOOK_COMPONENT_PATHS', COMPONENT_PATH);
    const plugins = await storybookTest({ configDir: CONFIG_DIR });
    const plugin = plugins.find((p) => p.name === 'storybook:component-test-transform-plugin')!;
    const { handler } = plugin.transform as {
      handler: (code: string, id: string) => Promise<{ code: string; map: object } | undefined>;
    };

    return handler(code, id);
  }

  it('maps the component source past the generated test imports', async () => {
    const code = `import { Body } from './typography';\n\nexport const Badge = () => <Body />;`;

    const { code: transformed, map } = (await transformComponent(code, COMPONENT_PATH))!;
    const lines = transformed.split('\n');
    const line = lines.indexOf('export const Badge = () => <Body />;');

    expect(new SourceMap(map as never).findOrigin(line + 1, 1)).toEqual({
      fileName: COMPONENT_PATH,
      lineNumber: 3,
      columnNumber: 1,
    });
  });

  it('leaves a file outside the component paths untouched', async () => {
    await expect(
      transformComponent('export const Other = () => null;', `${PACKAGE_ROOT}/src/Other.tsx`)
    ).resolves.toBeUndefined();
  });
});

describe('dependency pre-bundling', () => {
  it('lists the story globs as optimizer entries, relative to the root it returns', async () => {
    const config = await getPluginConfig(REPO_ROOT);

    expect(config.optimizeDeps?.entries).toEqual(['stories/**/*.stories.tsx']);
  });

  it('keeps the optimizer entries relative to that root when the tests have their own dir', async () => {
    const config = await getPluginConfig(REPO_ROOT, { dir: `${PACKAGE_ROOT}/stories` });

    expect(config.test.include).toEqual(['**/*.stories.tsx']);
    expect(config.optimizeDeps?.entries).toEqual(['stories/**/*.stories.tsx']);
  });
});

describe('project name', () => {
  const projectNameOverride = async () => {
    const plugins = await storybookTest({ configDir: CONFIG_DIR });
    const { config } = plugins.find((p) => p.name === 'storybook:workspace-name-override')!;
    return (config as { handler: () => unknown }).handler();
  };

  it('names the project after the config dir when Storybook starts the run', async () => {
    vi.stubEnv('VITEST_STORYBOOK', 'true');

    expect(await projectNameOverride()).toEqual({ test: { name: `storybook:${CONFIG_DIR}` } });
  });

  it('leaves the project name alone when the Vitest CLI starts the run', async () => {
    expect(await projectNameOverride()).toBeUndefined();
  });

  it('registers the same plugins for both, so they share a Vite dependency cache', async () => {
    const pluginNames = async () =>
      (await storybookTest({ configDir: CONFIG_DIR })).map((plugin) => plugin.name);
    const startedByVitest = await pluginNames();
    vi.stubEnv('VITEST_STORYBOOK', 'true');

    expect(await pluginNames()).toEqual(startedByVitest);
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

describe('module mocker runtime', () => {
  it("leaves out the plugin that injects Storybook's mocker runtime", async () => {
    const mockerRuntimePlugin = viteInjectMockerRuntime({ previewConfigPath: null });
    const mockLoaderPlugin = { name: 'storybook:mock-loader' };
    const applyPreset = presetApply.getMockImplementation()!;
    presetApply.mockImplementation(async (key: string, fallback?: unknown) =>
      key === 'viteCorePlugins'
        ? [mockerRuntimePlugin, [mockLoaderPlugin]]
        : applyPreset(key, fallback)
    );

    const plugins = (await storybookTest({ configDir: CONFIG_DIR })).flat();

    expect(plugins).not.toContain(mockerRuntimePlugin);
    expect(plugins).toContain(mockLoaderPlugin);
  });
});

describe('internal setup files', () => {
  it('registers internal setup files', async () => {
    const { test, plugin } = await getPluginConfig(REPO_ROOT);
    const project = {
      config: { browser: { enabled: true }, setupFiles: ['/repo/my-own-setup.ts'] },
    };

    await (plugin.configureVitest as (context: unknown) => Promise<void>)({
      vitest: { config: { coverage: { exclude: [] }, reporters: [] }, onClose: vi.fn() },
      project,
    });

    const resolve = (specifier: string) => fileURLToPath(import.meta.resolve(specifier));
    expect([...project.config.setupFiles, ...(test.setupFiles as string[])]).toEqual([
      '/repo/my-own-setup.ts',
      resolve('@storybook/addon-vitest/internal/setup-file.browser.4'),
      '@storybook/addon-vitest/internal/setup-file',
      '@storybook/addon-vitest/internal/setup-file-with-project-annotations',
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
      '@storybook/addon-vitest/internal/setup-file',
      '@storybook/addon-vitest/internal/setup-file-with-project-annotations',
    ]);
  });
});

describe('browser viewport', () => {
  it('starts the frame at the Storybook 11 default when no viewport is configured', async () => {
    const { test } = await getPluginConfig(PACKAGE_ROOT, { browser: { enabled: true } });

    expect(test.browser?.viewport).toEqual({ width: 1200, height: 900 });
  });

  it.each([
    { width: 1366, height: 768 },
    { width: 414, height: 896 },
  ])('respects a configured $width × $height viewport', async (viewport) => {
    const browser = { enabled: true, viewport };
    const { test } = await getPluginConfig(PACKAGE_ROOT, { browser });

    const merged = mergeConfig({ test: { browser } }, { test });
    expect(merged.test.browser.viewport).toEqual(viewport);
  });
});

describe('parallelism', () => {
  it.each([
    [1, 1],
    [4, 3],
    [32, 12],
  ])(
    'on %i cores, runs %i story files in parallel when Storybook starts Vitest, like `vitest run`',
    async (cores, maxWorkers) => {
      vi.stubEnv('VITEST_STORYBOOK', 'true');
      vi.mocked(availableParallelism).mockReturnValue(cores);

      const { test } = await getPluginConfig(PACKAGE_ROOT);

      expect(test.maxWorkers).toBe(maxWorkers);
    }
  );

  it('keeps the `maxWorkers` of the Vitest config when Storybook starts Vitest', async () => {
    vi.stubEnv('VITEST_STORYBOOK', 'true');
    vi.mocked(availableParallelism).mockReturnValue(8);
    const inputTestConfig = { maxWorkers: 2 };

    const { test } = await getPluginConfig(PACKAGE_ROOT, inputTestConfig);

    expect(mergeConfig({ test: inputTestConfig }, { test }).test.maxWorkers).toBe(2);
  });

  it('leaves the parallelism to Vitest when the Vitest CLI runs the tests', async () => {
    const { test } = await getPluginConfig(PACKAGE_ROOT);

    expect(test).not.toHaveProperty('maxWorkers');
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
      vitest: { config: { coverage: { exclude: [] }, reporters: [] }, onClose: vi.fn() },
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

describe('optimizeDeps', () => {
  const withFramework = (frameworkName: string) => {
    const applyPreset = presetApply.getMockImplementation()!;
    presetApply.mockImplementation(async (key: string, fallback?: unknown) => {
      if (key === 'framework') {
        return { name: frameworkName };
      }
      return applyPreset(key, fallback);
    });
  };

  it.each(['@storybook/react-vite', '@storybook/nextjs-vite'])(
    'pre-bundles react-dom/test-utils for %s',
    async (frameworkName) => {
      withFramework(frameworkName);

      const { optimizeDeps } = await getPluginConfig(PACKAGE_ROOT);

      expect(optimizeDeps?.include).toContain('react-dom/test-utils');
    }
  );

  it('does not pre-bundle react-dom/test-utils for Preact', async () => {
    // '@storybook/preact-vite' contains 'react', so a substring check on the framework name
    // used to add this entry to Preact projects without React installed (#36686).
    withFramework('@storybook/preact-vite');

    const { optimizeDeps } = await getPluginConfig(PACKAGE_ROOT);

    expect(optimizeDeps?.include).not.toContain('react-dom/test-utils');
  });
});

describe('docs addon', () => {
  const PREVIEW = `${CONFIG_DIR}/preview.ts`;

  const getDocsStub = async (options?: { disableAddonDocs: boolean }) => {
    const plugins = await storybookTest({ configDir: CONFIG_DIR, ...options });
    const stub = plugins.find((p) => p.name === 'storybook:stub-docs-plugin');
    return stub as
      | {
          resolveId: (id: string, importer?: string) => string | null;
          load: (id: string) => string | null;
        }
      | undefined;
  };

  it('loads Storybook without the docs addon', async () => {
    await storybookTest({ configDir: CONFIG_DIR });

    expect(experimental_loadStorybook).toHaveBeenCalledWith(
      expect.objectContaining({ build: { test: { disabledAddons: ['@storybook/addon-docs'] } } })
    );
  });

  const importDocsAddonOfProjectFile = async () => {
    const stub = (await getDocsStub())!;
    const code = stub.load(stub.resolveId('@storybook/addon-docs', PREVIEW)!)!;
    return import(`data:text/javascript,${encodeURIComponent(code)}`);
  };

  it('gives a project file that imports the docs addon an addon without annotations', async () => {
    const addonDocs = await importDocsAddonOfProjectFile();

    expect(addonDocs.default()).toEqual({});
  });

  it('gives that project file every export of the docs addon', async () => {
    const addonDocs = await importDocsAddonOfProjectFile();

    expectTypeOf<keyof typeof import('@storybook/addon-docs')>().toEqualTypeOf<
      'default' | 'DocsRenderer'
    >();
    expect(Object.keys(addonDocs).sort()).toEqual(['DocsRenderer', 'default']);
  });

  it('leaves the docs addon that a package imports, and its other entries, alone', async () => {
    const stub = (await getDocsStub())!;

    expect(
      stub.resolveId('@storybook/addon-docs', '/repo/node_modules/some-addon/dist/preview.js')
    ).toBeNull();
    expect(stub.resolveId('@storybook/addon-docs/blocks', PREVIEW)).toBeNull();
  });

  it('drops the Vite plugins of a docs addon that was loaded anyway', async () => {
    const applyPreset = presetApply.getMockImplementation()!;
    presetApply.mockImplementation(async (key: string, fallback?: unknown) =>
      key === 'viteFinal'
        ? {
            ...(fallback as object),
            plugins: [
              { name: 'storybook:mdx-plugin' },
              { name: 'storybook:package-deduplication' },
              { name: 'plugin-csf' },
              { name: 'vite:react' },
            ],
          }
        : applyPreset(key, fallback)
    );

    const plugins = await storybookTest({ configDir: CONFIG_DIR });

    expect(plugins.map((p) => p.name)).toEqual([
      'vite:react',
      'storybook:stub-docs-plugin',
      'vite-plugin-storybook-test',
      'storybook:workspace-name-override',
    ]);
  });

  it('loads the docs addon when `disableAddonDocs` is false', async () => {
    expect(await getDocsStub({ disableAddonDocs: false })).toBeUndefined();
    expect(experimental_loadStorybook).toHaveBeenCalledWith(
      expect.objectContaining({ build: undefined })
    );
  });
});
