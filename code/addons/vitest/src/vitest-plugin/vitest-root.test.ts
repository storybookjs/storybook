import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { SourceMap } from 'node:module';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultExclude, mergeConfig } from 'vitest/config';
import { type InlineConfig, createVitest } from 'vitest/node';

import { validateConfigurationFiles, versions } from 'storybook/internal/common';
import { StoryIndexGenerator, experimental_loadStorybook } from 'storybook/internal/core-server';
import { vitestTransform } from 'storybook/internal/csf-tools';
import { isTelemetryModuleEnabled } from 'storybook/internal/telemetry';

import { dirname, join, resolve } from 'pathe';

import { storybookTest } from './index.ts';

const REPO_ROOT = '/repo';
const PACKAGE_ROOT = '/repo/apps/storybook';
const CONFIG_DIR = '/repo/apps/storybook/.storybook';

vi.mock('storybook/internal/common', { spy: true });
vi.mock('storybook/internal/core-server', { spy: true });
vi.mock('storybook/internal/csf-tools', { spy: true });
vi.mock('storybook/internal/telemetry', { spy: true });

const presetApply = vi.fn();
const stories = vi.fn();

beforeEach(() => {
  vi.stubEnv('VITEST', 'true');
  stories.mockReturnValue(['../stories/**/*.stories.tsx']);

  presetApply.mockImplementation(async (key: string, fallback?: unknown) => {
    switch (key) {
      case 'stories':
        return stories();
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

async function getPluginConfig(
  invokingRoot: string,
  inputTestConfig?: InlineConfig,
  configDir = CONFIG_DIR
) {
  const plugins = await storybookTest({ configDir });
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

async function configureProject(
  plugin: Awaited<ReturnType<typeof getPluginConfig>>['plugin'],
  config: object
) {
  await (plugin.configureVitest as (context: unknown) => Promise<void>)({
    vitest: {
      config: { root: REPO_ROOT, coverage: { exclude: [] }, reporters: [] },
      onClose: vi.fn(),
    },
    project: { config },
  });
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
  it.each([
    { root: PACKAGE_ROOT, expected: 'stories/**/*.stories.tsx' },
    { root: '/repo/apps/alternate', expected: '../storybook/stories/**/*.stories.tsx' },
    {
      root: '/repo/apps/alternate',
      dir: REPO_ROOT,
      expected: 'apps/storybook/stories/**/*.stories.tsx',
    },
  ])(
    'matches story IDs relative to the resolved collection root for %j',
    async ({ root, dir, expected }) => {
      const componentPath = `${PACKAGE_ROOT}/src/Badge.tsx`;
      vi.stubEnv('STORYBOOK_COMPONENT_PATHS', componentPath);
      const { test, plugin } = await getPluginConfig(REPO_ROOT);
      const config = {
        root,
        dir,
        include: [...test.include!, '**/*.custom.ts'],
        exclude: ['**/ignored/**'],
      };

      await configureProject(plugin, config);

      expect(config.include).toEqual([expected, componentPath, '**/*.custom.ts']);
      expect(config.exclude).toEqual([
        '**/ignored/**',
        ...(expected.startsWith('../') ? ['../**/ignored/**'] : []),
        '**/*.mdx',
        ...(expected.startsWith('../') ? ['../**/*.mdx'] : []),
      ]);
    }
  );

  it('excludes MDX at the parent depth of stories in a sibling package', async () => {
    stories.mockReturnValue(['../../../sibling/**/*.{stories.ts,mdx}']);
    const { test, plugin } = await getPluginConfig(REPO_ROOT);
    const config = { root: PACKAGE_ROOT, include: test.include!, exclude: [] };

    await configureProject(plugin, config);

    expect(config.include).toEqual(['../../sibling/**/*.{stories.ts,mdx}']);
    expect(config.exclude).toEqual(['**/*.mdx', '../../**/*.mdx']);
  });

  it('matches new stories in Vitest and excludes stories from coverage relative to its root', async () => {
    const root = resolve(import.meta.dirname, '../..');
    const dir = resolve(root, 'src/vitest-plugin');
    const configDir = resolve(root, '.storybook');
    const userExclusion = resolve(root, 'src/helper.ts');
    stories.mockReturnValue(['../src/**/*.stories.ts', '!../src/private/**/*.stories.ts']);
    const vitest = await createVitest(
      { config: false, watch: false, cache: false },
      {
        root,
        plugins: await storybookTest({ configDir }),
        test: { dir, coverage: { exclude: [userExclusion] } },
      }
    );

    try {
      const [project] = vitest.projects;
      expect(project.matchesTestGlob(resolve(root, 'src/New.stories.ts'))).toBe(true);
      expect(project.matchesTestGlob(resolve(root, 'src/private/Private.stories.ts'))).toBe(true);
      expect(
        project.matchesTestGlob(resolve(configDir, '!../src/private/Private.stories.ts'))
      ).toBe(true);
      expect(project.matchesTestGlob(resolve(root, 'src/README.md'))).toBe(false);
      expect(project.matchesTestGlob(resolve(root, 'src/helper.ts'))).toBe(false);
      expect(vitest.config.coverage.exclude).toEqual(
        expect.arrayContaining([userExclusion, 'src/**/*.stories.ts'])
      );
      expect(vitest.config.coverage.exclude).not.toContain(resolve(root, 'src/**/*.stories.ts'));
    } finally {
      await vitest.close();
    }
  });

  it('matches Windows module IDs against escaped directory names and authored globs', async () => {
    stories.mockReturnValue([
      String.raw`../stories/\[route\]/**/Button.@(stories|story).ts`,
      { directory: String.raw`..\[examples]`, files: '**/*.stories.ts' },
      '!../stories/**/private/**',
    ]);
    vi.mocked(vitestTransform).mockResolvedValue({ code: '// transformed' } as Awaited<
      ReturnType<typeof vitestTransform>
    >);

    const { test, plugin } = await getPluginConfig(
      'D:/repo',
      undefined,
      String.raw`c:\repo\(app)\.storybook`
    );
    expect(test.include).toEqual([
      String.raw`C:/repo/\(app\)/stories/\[route\]/**/Button.@(stories|story).ts`,
      String.raw`C:/repo/\(app\)/\[examples\]/**/*.stories.ts`,
      String.raw`C:/repo/\(app\)/.storybook/\!../stories/**/private/**`,
    ]);

    const config = { root: String.raw`c:\repo\(app)`, include: test.include!, exclude: [] };
    await configureProject(plugin, config);
    expect(config.include).toEqual([
      String.raw`stories/\[route\]/**/Button.@(stories|story).ts`,
      String.raw`\[examples\]/**/*.stories.ts`,
      String.raw`.storybook/\!../stories/**/private/**`,
    ]);

    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(String.raw`C:\repo`);
    const relativeDir = { root: 'D:/repo', dir: '(app)', include: test.include!, exclude: [] };
    try {
      await configureProject(plugin, relativeDir);
      expect(relativeDir.include).toEqual(config.include);
    } finally {
      cwd.mockRestore();
    }

    const crossDrive = { root: 'D:/repo', include: test.include!, exclude: [...defaultExclude] };
    await configureProject(plugin, crossDrive);
    expect(crossDrive.include).toEqual(test.include);
    expect(crossDrive.exclude).toEqual([...defaultExclude, '**/*.mdx', 'C:/**/*.mdx']);

    const driveRoot = { root: 'c:/', include: test.include!, exclude: [] };
    await configureProject(plugin, driveRoot);
    expect(driveRoot.include).toEqual([
      String.raw`repo/\(app\)/stories/\[route\]/**/Button.@(stories|story).ts`,
      String.raw`repo/\(app\)/\[examples\]/**/*.stories.ts`,
      String.raw`repo/\(app\)/.storybook/\!../stories/**/private/**`,
    ]);

    const transform = plugin.transform as (code: string, id: string) => Promise<unknown>;
    await expect(
      transform('', String.raw`c:\repo\(app)\stories\[route]\Button.story.ts`)
    ).resolves.toEqual({ code: '// transformed' });
    await expect(transform('', 'C:/repo/(app)/[examples]/Example.stories.ts')).resolves.toEqual({
      code: '// transformed',
    });
    await expect(
      transform('', 'C:/repo/(app)/stories/[route]/private/Button.story.ts')
    ).resolves.toEqual({ code: '// transformed' });
    await expect(
      transform('', 'D:/repo/(app)/stories/[route]/Button.story.ts')
    ).resolves.toBeUndefined();
  });
});

describe('test exclude', () => {
  const button = 'packages/ui/src/Button.stories.tsx';
  const dependency = 'packages/ui/node_modules/some-dep/Fake.stories.tsx';
  const git = 'apps/shared/legacy/.git/Git.stories.tsx';
  const legacy = 'apps/shared/legacy/Old.stories.tsx';
  const files = [button, dependency, git, legacy];

  it.each([
    { name: 'default', exclude: undefined, collected: [button, legacy] },
    { name: 'custom', exclude: ['**/legacy/**'], collected: [button, dependency] },
    { name: 'empty', exclude: [], collected: files },
  ])(
    'applies $name excludes to stories outside the final Vitest test.dir',
    async ({ exclude, collected }) => {
      const root = await mkdtemp(join(tmpdir(), 'storybook-vitest-exclude-'));
      const dir = join(root, 'apps/storybook');
      const configDir = join(root, '.storybook');
      stories.mockReturnValue([
        '../packages/ui/**/*.stories.tsx',
        '../apps/shared/legacy/**/*.stories.tsx',
      ]);

      try {
        for (const file of files) {
          const path = join(root, file);
          await mkdir(dirname(path), { recursive: true });
          await writeFile(path, '');
        }
        await mkdir(dir, { recursive: true });

        const vitest = await createVitest(
          { config: false, watch: false, cache: false },
          {
            root,
            test: exclude === undefined ? {} : { exclude },
            plugins: [
              ...(await storybookTest({ configDir })),
              {
                name: 'late-test-dir',
                enforce: 'post',
                config: () => ({ test: { dir } }),
              },
            ],
          }
        );

        try {
          const [project] = vitest.projects;
          for (const file of files) {
            expect(project.matchesTestGlob(join(root, file)), file).toBe(collected.includes(file));
          }
          const { testFiles } = await project.globTestFiles();
          expect(testFiles.sort()).toEqual(collected.map((file) => join(root, file)).sort());

          const baseExcludes = exclude ?? defaultExclude;
          expect(project.config.exclude).toEqual([
            ...baseExcludes,
            ...baseExcludes.map((pattern) => `../../${pattern}`),
            ...baseExcludes.map((pattern) => `../${pattern}`),
            '**/*.mdx',
            '../../**/*.mdx',
            '../**/*.mdx',
          ]);
        } finally {
          await vitest.close();
        }
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    }
  );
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
  it('registers internal setup files', async () => {
    const { test, plugin } = await getPluginConfig(REPO_ROOT);
    const config = {
      root: REPO_ROOT,
      include: test.include!,
      exclude: [],
      browser: { enabled: true },
      setupFiles: ['/repo/my-own-setup.ts'],
    };

    await configureProject(plugin, config);

    const resolve = (specifier: string) => fileURLToPath(import.meta.resolve(specifier));
    expect([...config.setupFiles, ...(test.setupFiles as string[])]).toEqual([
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
    const { test, plugin } = await getPluginConfig(PACKAGE_ROOT, inputTestConfig);
    const config = {
      root: PACKAGE_ROOT,
      include: test.include!,
      exclude: [],
      setupFiles: [],
      ...projectConfig,
    };
    await configureProject(plugin, config);
    return config;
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
