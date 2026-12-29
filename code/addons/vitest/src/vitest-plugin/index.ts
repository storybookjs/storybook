import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Plugin } from 'vitest/config';
import { mergeConfig } from 'vitest/config';
import type { ViteUserConfig } from 'vitest/config';
import type {} from '@vitest/browser-playwright';

import {
  DEFAULT_FILES_PATTERN,
  HandledError,
  extractRenderer,
  getInterpretedFile,
  normalizeStories,
  optionalEnvToBoolean,
  resolvePathInStorybookCache,
  validateConfigurationFiles,
  versions,
} from 'storybook/internal/common';
import {
  type ProjectObservation,
  StoryIndexGenerator,
  Tag,
  experimental_loadStorybook,
  mapStaticDir,
  observeProject,
} from 'storybook/internal/core-server';
import { componentTransform, readConfig, vitestTransform } from 'storybook/internal/csf-tools';
import { MainFileMissingError } from 'storybook/internal/server-errors';
import {
  detectAgent,
  isTelemetryModuleEnabled,
  isWithinInitialSession,
  oneWayHash,
  telemetry,
  setTelemetryEnabled,
} from 'storybook/internal/telemetry';
import type { Presets, StoriesEntry } from 'storybook/internal/types';

import { match } from 'micromatch';
import { isAbsolute, join, normalize, resolve } from 'pathe';
import path from 'pathe';
import picocolors from 'picocolors';
import sirv from 'sirv';
import { dedent } from 'ts-dedent';
import type { PluginOption } from 'vite';

import { version as addonVersion } from '../../package.json';
// Shared plugins from builder-vite (relative import to prebundle without adding a package dependency)
import { escapeLiteralGlobPath } from '../../../../builders/builder-vite/src/utils/escape-glob-path.ts';
import { withoutVitePlugins } from '../../../../builders/builder-vite/src/utils/without-vite-plugins.ts';
import {
  STORYBOOK_CORE_GHOST_STORIES_PROVIDE_KEY,
  STORYBOOK_CORE_RENDER_ANALYSIS_PROVIDE_KEY,
  STORYBOOK_TEST_FEATURES_PROVIDE_KEY,
  STORYBOOK_TEST_INITIAL_GLOBALS_PROVIDE_KEY,
} from '../constants.ts';
import type { InternalOptions, UserOptions } from './types.ts';
import { AgentTelemetryReporter } from './agent-telemetry-reporter.ts';
import { isStorybookInternalFrame } from './stack-frames.ts';
import { getIncompatibleStorybookMessage } from './version-check.ts';

const WORKING_DIR = process.cwd();
const DRIVE_PREFIX = /^[a-z]:\//i;

function getStoryTestPattern(configDir: string, story: StoriesEntry): string {
  if (typeof story !== 'string') {
    const directory = escapeLiteralGlobPath(resolve(configDir, story.directory));
    return `${directory}/${story.files ?? DEFAULT_FILES_PATTERN}`;
  }

  // POSIX joining preserves escapes in the authored glob.
  return posix.isAbsolute(story) || DRIVE_PREFIX.test(story)
    ? story.replace(DRIVE_PREFIX, (drive) => drive.toUpperCase())
    : posix.join(escapeLiteralGlobPath(configDir), story.replace(/^!(?!\()/, '\\!'));
}

function relativizeStoryTestPattern(escapedRoot: string, pattern: string): string {
  const drive = pattern.match(DRIVE_PREFIX)?.[0];
  if (drive && !escapedRoot.startsWith(drive)) {
    return pattern;
  }
  return posix.relative(escapedRoot, pattern);
}

const defaultOptions = {
  storybookScript: undefined,
  configDir: resolve(join(WORKING_DIR, '.storybook')),
  storybookUrl: 'http://localhost:6006',
  disableAddonDocs: true,
  initialGlobals: {},
} satisfies UserOptions;

const extractTagsFromPreview = async (configDir: string) => {
  const previewConfigPath = getInterpretedFile(join(resolve(configDir), 'preview'));

  if (!previewConfigPath) {
    return [];
  }
  const previewConfig = await readConfig(previewConfigPath);
  const tags =
    previewConfig.inspect(['tags']).kind === 'value' ? previewConfig.getValue(['tags']) : [];
  if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string')) {
    throw new HandledError('Preview tags must be a static array of strings');
  }
  return tags;
};

const getStoryGlobsAndFiles = async (
  presets: Presets,
  directories: { configDir: string; workingDir: string }
) => {
  const stories = await presets.apply('stories', []);

  const normalizedStories = normalizeStories(stories, {
    configDir: directories.configDir,
    workingDir: directories.workingDir,
  });

  const matchingStoryFiles = await StoryIndexGenerator.findMatchingFilesForSpecifiers(
    normalizedStories,
    directories.workingDir
  );

  return {
    storiesGlobs: stories,
    storiesFiles: StoryIndexGenerator.storyFileNames(
      new Map(matchingStoryFiles.map(([specifier, cache]) => [specifier, cache]))
    ),
  };
};

/**
 * Plugin to stub MDX imports during testing This prevents the need to process MDX files in the test
 * environment
 */
const mdxStubPlugin: Plugin = {
  name: 'storybook:stub-mdx-plugin',
  enforce: 'pre',
  resolveId(id) {
    if (id.endsWith('.mdx')) {
      return id;
    }
    return null;
  },
  load(id) {
    if (id.endsWith('.mdx')) {
      return `export default {};`;
    }
    return null;
  },
};

// Transforming components and extracting args can be expensive because of docgen
// so we pass the paths via env variable and use as filter to only transform the files we need
const getComponentTestPaths = (): string[] => {
  const envPaths = process.env.STORYBOOK_COMPONENT_PATHS;

  if (!envPaths) {
    return [];
  }

  return envPaths.split(';').filter(Boolean);
};

const createComponentTestTransformPlugin = (presets: Presets, configDir: string): Plugin => {
  const storybookComponentTestPaths: string[] = getComponentTestPaths();

  return {
    name: 'storybook:component-test-transform-plugin',
    transform: {
      order: 'pre',
      async handler(code, id) {
        if (!optionalEnvToBoolean(process.env.VITEST) || storybookComponentTestPaths.length === 0) {
          return undefined;
        }

        const resolvedId = path.resolve(id);
        const matches = storybookComponentTestPaths.some(
          (testPath) =>
            resolvedId === testPath ||
            resolvedId.startsWith(testPath + path.sep) ||
            resolvedId.endsWith(testPath)
        );

        // We only transform paths included in STORYBOOK_COMPONENT_PATHS
        if (!matches) {
          return undefined;
        }

        return componentTransform({
          code,
          fileName: id,
          getComponentArgTypes: async ({ componentName, fileName }) =>
            presets.apply('internal_getArgTypesData', null, {
              componentFilePath: fileName,
              componentExportName: componentName,
              configDir,
            }),
        });
      },
    },
  };
};

// A globstar cannot match `..`, so apply each `**/` exclude at every out-of-root story depth.
const getTestExclude = (exclude: string[], includeStories: string[]) => {
  const parentPrefixes = new Set(
    includeStories.flatMap((story) => story.match(/^(?:\.\.\/)+/) ?? [])
  );

  const rebasedExclude = [...parentPrefixes].flatMap((prefix) =>
    exclude.filter((pattern) => pattern.startsWith('**/')).map((pattern) => `${prefix}${pattern}`)
  );

  return [...exclude, ...rebasedExclude];
};

interface ApiPermissions {
  allowWrite?: boolean;
  allowExec?: boolean;
}

const toApiPermissions = (api: unknown): ApiPermissions =>
  api && typeof api === 'object' ? (api as ApiPermissions) : {};

// Users on Vitest 4 may have set the permissions on `browser.api`, which Vitest 5 no longer types.
const getUserApiPermissions = (testConfig: ViteUserConfig['test']): ApiPermissions => {
  const api = toApiPermissions(testConfig?.api);
  const browserApi = toApiPermissions((testConfig?.browser as { api?: unknown } | undefined)?.api);
  return {
    allowWrite: api.allowWrite ?? browserApi.allowWrite,
    allowExec: api.allowExec ?? browserApi.allowExec,
  };
};

export const storybookTest = async (options?: UserOptions): Promise<Plugin[]> => {
  if (!optionalEnvToBoolean(process.env.VITEST)) {
    return [];
  }

  // Fail early with a clear message instead of crashing on a missing internal API later on
  const incompatible = getIncompatibleStorybookMessage(addonVersion, versions.storybook);
  if (incompatible) {
    throw new HandledError(incompatible);
  }

  const finalOptions = {
    ...defaultOptions,
    ...options,
    configDir: options?.configDir
      ? resolve(WORKING_DIR, options.configDir)
      : defaultOptions.configDir,
    tags: {
      include: options?.tags?.include ?? [Tag.TEST],
      exclude: options?.tags?.exclude ?? [],
      skip: options?.tags?.skip ?? [],
    },
  } as InternalOptions;

  if (optionalEnvToBoolean(process.env.DEBUG)) {
    finalOptions.debug = true;
  }

  // To be accessed by the global setup file
  process.env.__STORYBOOK_URL__ = finalOptions.storybookUrl;
  process.env.__STORYBOOK_SCRIPT__ = finalOptions.storybookScript;

  // We signal the test runner that we are not running it via Storybook
  // We are overriding the environment variable to 'true' if vitest runs via @storybook/addon-vitest's backend
  const isVitestStorybook = optionalEnvToBoolean(process.env.VITEST_STORYBOOK);

  const directories = {
    configDir: finalOptions.configDir,
    workingDir: WORKING_DIR,
  };

  const { presets } = await experimental_loadStorybook({
    configDir: finalOptions.configDir,
    packageJson: {},
  });

  const stories = await presets.apply('stories', []);
  const storyTestPatterns = stories.map((story) =>
    getStoryTestPattern(finalOptions.configDir, story)
  );

  const commonConfig = { root: resolve(finalOptions.configDir, '..') };

  const [
    corePlugins,
    { storiesGlobs },
    framework,
    viteConfigFromStorybook,
    staticDirs,
    previewLevelTags,
    core,
    features,
  ] = await Promise.all([
    presets.apply<PluginOption[]>('viteCorePlugins', []),
    getStoryGlobsAndFiles(presets, directories),
    presets.apply('framework', undefined),
    presets.apply<{ plugins?: Plugin[]; root: string }>('viteFinal', commonConfig),
    presets.apply('staticDirs', []),
    extractTagsFromPreview(finalOptions.configDir),
    presets.apply('core'),
    presets.apply('features', {}),
  ]);

  await setTelemetryEnabled(!core?.disableTelemetry);

  const pluginsToIgnore = [
    'storybook:react-docgen-plugin',
    'vite:react-docgen-typescript', // aka @joshwooding/vite-plugin-react-docgen-typescript
    'storybook:svelte-docgen-plugin',
    'storybook:vue-component-meta-plugin',
  ];

  if (finalOptions.disableAddonDocs) {
    pluginsToIgnore.push('storybook:package-deduplication', 'storybook:mdx-plugin');
  }

  // filter out plugins that we know are unnecesary for tests, eg. docgen plugins
  const plugins: Plugin[] = [
    ...(corePlugins as Plugin[]),
    ...(await withoutVitePlugins(viteConfigFromStorybook.plugins ?? [], pluginsToIgnore)),
  ];

  if (finalOptions.disableAddonDocs) {
    plugins.push(mdxStubPlugin);
  }

  let observation: Promise<ProjectObservation | undefined> | undefined;
  let agent: ReturnType<typeof detectAgent> | undefined;
  let withinAgenticSetupSession = false;

  let userApiPermissions: ApiPermissions = {};

  const storybookTestPlugin: Plugin = {
    name: 'vite-plugin-storybook-test',
    async transformIndexHtml(html) {
      const [frameworkOptions, headHtmlSnippet, bodyHtmlSnippet] = await Promise.all([
        presets.apply('frameworkOptions'),
        presets.apply('previewHead'),
        presets.apply('previewBody'),
      ]);

      return html
        .replace(
          '</head>',
          `<script>window.FRAMEWORK_OPTIONS = ${JSON.stringify(frameworkOptions)};</script>${headHtmlSnippet ?? ''}</head>`
        )
        .replace('<body>', `<body>${bodyHtmlSnippet ?? ''}`);
    },
    async config(nonMutableInputConfig, { mode }) {
      // Awaited only by the test-run event and on close, so it never delays the tests.
      observation = observeProject(finalOptions.configDir);

      if (isTelemetryModuleEnabled()) {
        agent = detectAgent();
        withinAgenticSetupSession = !!agent && (await isWithinInitialSession('ai-setup'));
      }

      if (mode) {
        // Needed for `preset.apply('env')` to work correctly
        process.env.BUILD_TARGET = mode;
      }
      // ! We're not mutating the input config, instead we're returning a new partial config
      // ! see https://vite.dev/guide/api-plugin.html#config
      try {
        await validateConfigurationFiles(finalOptions.configDir);
      } catch {
        throw new MainFileMissingError({
          location: finalOptions.configDir,
          source: 'vitest',
        });
      }

      const frameworkName = typeof framework === 'string' ? framework : framework.name;

      // If we end up needing to know if we are running in browser mode later
      // const isRunningInBrowserMode = config.plugins.find((plugin: Plugin) =>
      //   plugin.name?.startsWith('vitest:browser')
      // )

      const testConfig = nonMutableInputConfig.test;

      // The renderer, not a substring of the framework name: '@storybook/preact-vite' contains
      // 'react', which used to add react-dom/test-utils to Preact projects (#36685/#36686).
      const renderer = frameworkName ? await extractRenderer(frameworkName) : null;

      const projectId = oneWayHash(finalOptions.configDir);

      userApiPermissions = getUserApiPermissions(testConfig);

      const baseConfig: Omit<ViteUserConfig, 'plugins'> = {
        cacheDir: resolvePathInStorybookCache('sb-vitest', projectId),
        test: {
          expect: { requireAssertions: false },

          onStackTrace: (error, frame) => {
            if (isStorybookInternalFrame(frame.file)) {
              return false;
            }
            return nonMutableInputConfig.test?.onStackTrace?.(error, frame) ?? true;
          },

          setupFiles: [
            '@storybook/addon-vitest/internal/setup-file',
            '@storybook/addon-vitest/internal/setup-file-with-project-annotations',
          ],

          ...(finalOptions.storybookScript
            ? {
                globalSetup: [
                  fileURLToPath(
                    import.meta.resolve('@storybook/addon-vitest/internal/global-setup')
                  ),
                ],
              }
            : {}),

          env: {
            /**
             * We do this late, because we need vitest's --mode to be available and set to
             * BUILD_MODE. Unfortunately, the dependencies we use to load .env files can only be
             * configured using that environment variable. We need it to be synced up with the mode
             * that vitest is running in, or risk leaking envs from the wrong file.
             *
             * @see https://github.com/storybookjs/storybook/issues/33101
             */
            ...(await presets.apply('env', {})),
            // To be accessed by the setup file
            __STORYBOOK_URL__: finalOptions.storybookUrl,

            VITEST_STORYBOOK: isVitestStorybook ? 'true' : 'false',
            __VITEST_INCLUDE_TAGS__: finalOptions.tags.include.join(','),
            __VITEST_EXCLUDE_TAGS__: finalOptions.tags.exclude.join(','),
            __VITEST_SKIP_TAGS__: finalOptions.tags.skip.join(','),
          },

          provide: {
            [STORYBOOK_TEST_FEATURES_PROVIDE_KEY]: features,
            [STORYBOOK_CORE_GHOST_STORIES_PROVIDE_KEY]: !!process.env.STORYBOOK_COMPONENT_PATHS,
            [STORYBOOK_CORE_RENDER_ANALYSIS_PROVIDE_KEY]:
              !!process.env.STORYBOOK_COMPONENT_PATHS || withinAgenticSetupSession,
            [STORYBOOK_TEST_INITIAL_GLOBALS_PROVIDE_KEY]: finalOptions.initialGlobals,
          },

          include: [...storyTestPatterns, ...getComponentTestPaths()],

          browser: {
            // if there is a test.browser config AND test.browser.screenshotFailures is not explicitly set, we set it to false
            ...(nonMutableInputConfig.test?.browser &&
            nonMutableInputConfig.test.browser.screenshotFailures === undefined
              ? {
                  screenshotFailures: false,
                }
              : {}),

            // Inject the cursor reset command we use to prevent accidental hover states when running
            // Storybook tests in Chromium on Linux. There is a known race condition / special code path
            // in Chromium causing it to sometimes apply :hover to the element under the mouse cursor even
            // when there was no mouse movement.
            commands: {
              async resetMousePosition(ctx) {
                if (ctx.provider.name === 'playwright') {
                  await ctx.page.mouse.move(-1000, -1000);
                }
              },
            },
          },
        },

        optimizeDeps: {
          include: [
            '@storybook/addon-vitest/internal/setup-file',
            '@storybook/addon-vitest/internal/setup-file.browser.4',
            '@storybook/addon-vitest/internal/global-setup',
            '@storybook/addon-vitest/internal/test-utils',
            'storybook/preview-api',
            // imported by the setup files; without pinning, its CJS-only deps (via
            // @testing-library/dom) reach the browser raw on hoisted node_modules layouts
            'storybook/test',
            ...(renderer === 'react' ? ['react-dom/test-utils'] : []),
          ],
          // Vitest only excludes these when coverage is enabled at startup. Storybook can enable
          // coverage later, and without this Vite would optimize them mid-run and reload the tests.
          exclude: ['@vitest/coverage-v8/browser', '@vitest/coverage-istanbul'],
        },

        define: {
          ...(frameworkName?.includes('vue3')
            ? { __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' }
            : {}),
          FEATURES: JSON.stringify(features),
        },
      };

      const config = mergeConfig(baseConfig, viteConfigFromStorybook);

      // alert the user of problems
      if ((nonMutableInputConfig.test?.include?.length ?? 0) > 0) {
        // remove the user's existing include, because we're replacing it with our own heuristic based on main.ts#stories
        // @ts-expect-error: Ignore
        nonMutableInputConfig.test.include = [];
        console.log(
          picocolors.yellow(dedent`
            Warning: Starting in Storybook 8.5.0-alpha.18, the "test.include" option in Vitest is discouraged in favor of just using the "stories" field in your Storybook configuration.

            The values you passed to "test.include" will be ignored, please remove them from your Vitest configuration where the Storybook plugin is applied.

            More info: https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#addon-test-indexing-behavior-of-storybookaddon-test-is-changed
          `)
        );
      }

      // return the new config, it will be deep-merged by vite
      return config;
    },
    async configureVitest(context) {
      const { config } = context.project;
      const { config: globalConfig } = context.vitest;
      // Vitest matches new files against IDs relative to the resolved collection root.
      const collectionRoot = config.dir || config.root;
      const root = escapeLiteralGlobPath(
        isAbsolute(collectionRoot) ? normalize(collectionRoot) : join(process.cwd(), collectionRoot)
      );
      const relativePatterns = new Map(
        storyTestPatterns.map((pattern) => [pattern, relativizeStoryTestPattern(root, pattern)])
      );
      config.include = config.include.map((pattern) => relativePatterns.get(pattern) ?? pattern);

      // Vitest copies test includes into coverage exclusions before configureVitest.
      // Coverage uses the global root, or selected project roots when filtered by project.
      const coverageRoot = escapeLiteralGlobPath(
        normalize(globalConfig.project?.length ? config.root : globalConfig.root)
      );
      globalConfig.coverage.exclude = globalConfig.coverage.exclude.map((pattern) =>
        relativePatterns.has(pattern) ? relativizeStoryTestPattern(coverageRoot, pattern) : pattern
      );
      globalConfig.coverage.exclude.push('storybook-static');

      // A globstar cannot match the leading parent segments in an out-of-root story ID.
      const mdxExcludes = new Set(['**/*.mdx']);
      for (const pattern of relativePatterns.values()) {
        const prefix = pattern.match(/^(?:(?:\.\.\/)+|[A-Z]:\/)/)?.[0];
        if (prefix) {
          mdxExcludes.add(`${prefix}**/*.mdx`);
        }
      }
      // Vitest supplies defaults only when the user leaves `test.exclude` unset.
      config.exclude = [
        ...getTestExclude(config.exclude, [...relativePatterns.values()]),
        ...mdxExcludes,
      ];

      const isBrowserModeEnabled = config.browser?.enabled === true;

      if (isBrowserModeEnabled) {
        const browserSetupFile = fileURLToPath(
          import.meta.resolve('@storybook/addon-vitest/internal/setup-file.browser.4')
        );

        if (!context.project.config.setupFiles.includes(browserSetupFile)) {
          context.project.config.setupFiles.push(browserSetupFile);
        }

        // Story code runs in the browser, and Vitest otherwise lets it write files and run commands
        // in Node through its API whenever the server is bound to loopback. Vitest 5 reads these
        // permissions from `api`; Vitest 4 reads `browser.api` as well.
        const { api, browser } = context.project.config as {
          api: ApiPermissions;
          browser: { api?: ApiPermissions };
        };
        for (const target of [api, browser.api]) {
          if (target) {
            target.allowWrite = userApiPermissions.allowWrite ?? false;
            target.allowExec = userApiPermissions.allowExec ?? false;
          }
        }
      }

      // Vitest can end the process before the observation writes, so closing waits for it.
      context.vitest.onClose(async () => {
        await observation;
      });

      // NOTE: we start telemetry immediately but do not wait on it. Typically it should complete
      // before the tests do. If not we may miss the event, we are OK with that.
      const { watch, coverage } = context.vitest.config;
      telemetry(
        'test-run',
        async () => ({
          runner: 'vitest',
          watch,
          coverage: !!coverage?.enabled,
          projectObservation: await observation,
        }),
        { configDir: finalOptions.configDir }
      );

      if (isTelemetryModuleEnabled()) {
        // When an agent is running vitest via CLI, inject a reporter that sends
        // detailed test result telemetry (pass/fail, error analysis, empty renders).
        //
        // STORYBOOK_INTERNAL_TEST_RUN is set by the dev server when it spawns
        // vitest internally (ghost-stories, ai-setup-final-scoring). Those runs
        // are not part of the agent's iterative self-healing loop, so we skip
        // installing the reporter to avoid emitting `ai-setup-self-healing-scoring`
        // events whose results would misleadingly attribute ghost-stories /
        // final-scoring outcomes to the self-healing loop.
        if (agent && withinAgenticSetupSession && !process.env.STORYBOOK_INTERNAL_TEST_RUN) {
          context.vitest.config.reporters.push(
            new AgentTelemetryReporter({
              configDir: finalOptions.configDir,
              agent,
            })
          );
        }
      }
    },
    async configureServer(server) {
      if (staticDirs) {
        for (const staticDir of staticDirs) {
          try {
            const { staticPath, targetEndpoint } = mapStaticDir(staticDir, directories.configDir);
            server.middlewares.use(
              targetEndpoint,
              sirv(staticPath, {
                dev: true,
                etag: true,
                extensions: [],
              })
            );
          } catch (e) {
            console.warn(e);
          }
        }
      }
    },
    async transform(code, id) {
      const normalizedId = normalize(id);

      if (match([normalizedId], storyTestPatterns).length > 0) {
        return vitestTransform({
          code,
          fileName: id,
          configDir: finalOptions.configDir,
          tagsFilter: finalOptions.tags,
          stories: storiesGlobs,
          previewLevelTags,
        });
      }
    },
  };

  if (getComponentTestPaths().length > 0) {
    plugins.push(createComponentTestTransformPlugin(presets, finalOptions.configDir));
  }

  plugins.push(storybookTestPlugin);

  // When running tests via the Storybook UI, we need
  // to find the right project to run, thus we override
  // with a unique identifier using the path to the config dir
  if (isVitestStorybook) {
    const projectName = `storybook:${normalize(finalOptions.configDir)}`;
    plugins.push({
      name: 'storybook:workspace-name-override',
      config: {
        order: 'pre',
        handler: () => {
          return {
            test: {
              name: projectName,
            },
          };
        },
      },
    });
  }
  return plugins;
};

export default storybookTest;
