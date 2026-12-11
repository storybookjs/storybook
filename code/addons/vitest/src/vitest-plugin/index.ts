import { statSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

import type { Plugin } from 'vitest/config';
import { mergeConfig } from 'vitest/config';
import type { ViteUserConfig } from 'vitest/config';
import type {} from '@vitest/browser-playwright';

import {
  DEFAULT_FILES_PATTERN,
  HandledError,
  getInterpretedFile,
  optionalEnvToBoolean,
  resolvePathInStorybookCache,
  validateConfigurationFiles,
  versions,
} from 'storybook/internal/common';
import { Tag, experimental_loadStorybook, mapStaticDir } from 'storybook/internal/core-server';
import {
  componentTransform,
  isCsfFactoryPreview,
  readConfig,
  vitestTransform,
} from 'storybook/internal/csf-tools';
import { MainFileMissingError } from 'storybook/internal/server-errors';
import {
  detectAgent,
  isTelemetryModuleEnabled,
  isWithinInitialSession,
  oneWayHash,
  telemetry,
  setTelemetryEnabled,
} from 'storybook/internal/telemetry';
import type { Presets } from 'storybook/internal/types';

import { matcher as createGlobMatcher } from 'micromatch';
import { join, normalize, relative, resolve, sep } from 'pathe';
import path from 'pathe';
import picocolors from 'picocolors';
import sirv from 'sirv';
import { dedent } from 'ts-dedent';
import type { PluginOption } from 'vite';

import { version as addonVersion } from '../../package.json';
// Shared helpers from builder-vite (relative imports to prebundle without adding a package dependency)
import { generateProjectAnnotationsCode } from '../../../../builders/builder-vite/src/codegen-project-annotations.ts';
import { withoutVitePlugins } from '../../../../builders/builder-vite/src/utils/without-vite-plugins.ts';
import {
  DEFAULT_VIEWPORT_DIMENSIONS,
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

/** How many test files `vitest run` runs in parallel in browser mode when nothing is configured. */
const getRunModeMaxWorkers = () => Math.max(Math.min(12, availableParallelism() - 1), 1);

type ParallelismConfig = {
  maxWorkers?: number;
  fileParallelism?: boolean;
  browser?: { fileParallelism?: boolean };
  providedOptions?: { maxWorkers?: boolean };
};

/**
 * Whether the user chose how many test files run in parallel, with `maxWorkers` or by turning
 * `fileParallelism` off. Vitest 5 always resolves `maxWorkers` to a number and records what the
 * user provided; Vitest 4 leaves the option unset.
 */
const hasUserParallelism = (context: { vitest: { config: object }; project: { config: object } }) =>
  ([context.project.config, context.vitest.config] as ParallelismConfig[]).some(
    (config) =>
      config.fileParallelism === false ||
      config.browser?.fileParallelism === false ||
      (config.providedOptions ? !!config.providedOptions.maxWorkers : !!config.maxWorkers)
  );

type LoadedStorybookData = {
  presets: Presets;
  corePlugins: PluginOption[];
  stories: any[];
  framework: any;
  viteConfigFromStorybook: { plugins?: Plugin[]; root: string };
  staticDirs: any[];
  previewLevelTags: string[];
  isCsf4: boolean;
  core: any;
  features: Record<string, any>;
  optimizeViteDeps: string[];
};

const getFileStamp = (filePath: string | undefined) => {
  if (!filePath) {
    return '';
  }
  try {
    const stats = statSync(filePath);
    return `${filePath}:${stats.mtimeMs}:${stats.size}`;
  } catch {
    return '';
  }
};

// Vitest evaluates vite.config.ts multiple times in one process (main config, project config,
// browser Vite server). Cache preset loading by configDir + main/preview file stamps so repeated
// invocations reuse the loaded presets instead of booting Storybook three times per run.
const loadedStorybookCache = new Map<string, Promise<LoadedStorybookData>>();

const loadStorybookData = (
  configDir: string,
  disableAddonDocs: boolean
): Promise<LoadedStorybookData> => {
  const mainPath = getInterpretedFile(join(configDir, 'main'));
  const previewPath = getInterpretedFile(join(configDir, 'preview'));
  const mainStamp = getFileStamp(mainPath);
  const cacheKey = mainStamp
    ? `${configDir}|${disableAddonDocs ? '1' : '0'}|${mainStamp}|${getFileStamp(previewPath)}`
    : '';

  if (cacheKey) {
    const cached = loadedStorybookCache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const promise = (async (): Promise<LoadedStorybookData> => {
    const { presets } = await experimental_loadStorybook({
      configDir,
      packageJson: {},
      ...(disableAddonDocs
        ? {
            build: {
              test: {
                disabledAddons: ['@storybook/addon-docs', '@storybook/addon-essentials/docs'],
              },
            },
          }
        : {}),
    });

    const commonConfig = { root: resolve(configDir, '..') };

    const [
      corePlugins,
      stories,
      framework,
      viteConfigFromStorybook,
      staticDirs,
      previewMetadata,
      core,
      features,
      optimizeViteDeps,
    ] = await Promise.all([
      presets.apply<PluginOption[]>('viteCorePlugins', []),
      presets.apply<any[]>('stories', []),
      presets.apply('framework', undefined),
      presets.apply<{ plugins?: Plugin[]; root: string }>('viteFinal', commonConfig),
      presets.apply<any[]>('staticDirs', []),
      extractPreviewMetadata(configDir),
      presets.apply('core'),
      presets.apply<Record<string, any>>('features', {}),
      presets.apply<string[]>('optimizeViteDeps', []),
    ]);

    return {
      presets,
      corePlugins,
      stories,
      framework,
      viteConfigFromStorybook,
      staticDirs,
      previewLevelTags: previewMetadata.tags,
      isCsf4: previewMetadata.isCsf4,
      core,
      features,
      optimizeViteDeps,
    };
  })();

  if (cacheKey) {
    loadedStorybookCache.set(cacheKey, promise);
    promise.catch(() => {
      if (loadedStorybookCache.get(cacheKey) === promise) {
        loadedStorybookCache.delete(cacheKey);
      }
    });
  }

  return promise;
};

const defaultOptions = {
  storybookScript: undefined,
  configDir: resolve(join(WORKING_DIR, '.storybook')),
  storybookUrl: 'http://localhost:6006',
  disableAddonDocs: true,
  initialGlobals: {},
} satisfies UserOptions;

const extractPreviewMetadata = async (configDir: string) => {
  const previewConfigPath = getInterpretedFile(join(resolve(configDir), 'preview'));

  if (!previewConfigPath) {
    return { tags: [] as string[], isCsf4: false };
  }
  const previewConfig = await readConfig(previewConfigPath);
  const tags =
    previewConfig.inspect(['tags']).kind === 'value' ? previewConfig.getValue(['tags']) : [];
  if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string')) {
    throw new HandledError('Preview tags must be a static array of strings');
  }
  return { tags, isCsf4: isCsfFactoryPreview(previewConfig) };
};

const ADDON_DOCS_STUB_ID = '\0storybook:addon-docs-stub';
const EMPTY_PREVIEW_STUB_ID = '\0storybook:empty-preview-stub';

const stubbedPreviewSuffixes = ['/entry-preview-argtypes.js', '/entry-preview-docs.js'];

/**
 * Keeps docs out of story tests: MDX files become empty modules, `@storybook/addon-docs` becomes
 * its preview annotations alone, and renderer docs/argtypes preview entries become empty modules.
 *
 * The package entry exports `DocsRenderer` next to the `addonDocs()` preview addon, so a preview
 * written with `definePreview({ addons: [addonDocs()] })` would otherwise load every docs block
 * into the frame of each story file, where no docs render.
 */
const docsStubPlugin: Plugin = {
  name: 'storybook:stub-docs-plugin',
  enforce: 'pre',
  resolveId(id, importer) {
    if (id.endsWith('.mdx')) {
      return id;
    }
    // Only the project's own files get the stub, such as its preview. A package that imports the
    // entry may need the real `DocsRenderer`.
    if (id === '@storybook/addon-docs' && !importer?.includes('node_modules')) {
      return ADDON_DOCS_STUB_ID;
    }
    if (stubbedPreviewSuffixes.some((suffix) => id.endsWith(suffix))) {
      return EMPTY_PREVIEW_STUB_ID;
    }
    return null;
  },
  load(id) {
    if (id.endsWith('.mdx') || id === EMPTY_PREVIEW_STUB_ID) {
      return `export default {};`;
    }
    if (id === ADDON_DOCS_STUB_ID) {
      return dedent`
        export default () => ({});

        export class DocsRenderer {
          render() {
            throw new Error('Docs do not render in story tests, set disableAddonDocs: false in storybookTest() to render them.');
          }
          unmount() {}
        }
      `;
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
          return code;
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
          return code;
        }

        const result = await componentTransform({
          code,
          fileName: id,
          getComponentArgTypes: async ({ componentName, fileName }) =>
            presets.apply('internal_getArgTypesData', null, {
              componentFilePath: fileName,
              componentExportName: componentName,
              configDir,
            }),
        });

        return result.code;
      },
    },
  };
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

  const {
    presets,
    corePlugins,
    stories,
    framework,
    viteConfigFromStorybook,
    staticDirs,
    previewLevelTags,
    isCsf4,
    core,
    features,
    optimizeViteDeps,
  } = await loadStorybookData(finalOptions.configDir, finalOptions.disableAddonDocs);
  const storiesGlobs = stories;

  await setTelemetryEnabled(!core?.disableTelemetry);

  const pluginsToIgnore = [
    'storybook:react-docgen-plugin',
    'vite:react-docgen-typescript', // aka @joshwooding/vite-plugin-react-docgen-typescript
    'storybook:svelte-docgen-plugin',
    'storybook:vue-component-meta-plugin',
    // storybook:optimize-deps-plugin builds a full StoryIndexGenerator on every Vitest start and
    // adds Storybook's preview runtime + docs blocks + every story path to optimizeDeps. Vitest
    // already scans test.include, and we forward the needed preset optimizeViteDeps below.
    'storybook:optimize-deps-plugin',
  ];

  if (finalOptions.disableAddonDocs) {
    pluginsToIgnore.push(
      'storybook:package-deduplication',
      'storybook:mdx-plugin',
      // plugin-csf (from @storybook/addon-docs) reads and re-parses every story file from disk to
      // attach `parameters.docs.source.originalSource` and JSDoc descriptions, which story tests
      // do not render.
      'plugin-csf',
      'unplugin-csf'
    );
  }

  // filter out plugins that we know are unnecesary for tests, eg. docgen plugins
  const plugins: Plugin[] = [
    ...((await withoutVitePlugins(corePlugins ?? [], pluginsToIgnore)) as Plugin[]),
    ...((await withoutVitePlugins(
      viteConfigFromStorybook.plugins ?? [],
      pluginsToIgnore
    )) as Plugin[]),
  ];

  if (finalOptions.disableAddonDocs) {
    plugins.push(docsStubPlugin);
  }

  let agent: ReturnType<typeof detectAgent> | undefined;
  let withinAgenticSetupSession = false;

  let userApiPermissions: ApiPermissions = {};
  let resolvedProjectRoot = WORKING_DIR;
  let storyFileMatchers: ((value: string) => boolean)[] = [];
  let cachedBrowserSetupCode: Promise<string> | undefined;
  let cachedHtmlSnippets:
    | Promise<{
        frameworkOptions: unknown;
        headHtmlSnippet: string | undefined;
        bodyHtmlSnippet: string | undefined;
      }>
    | undefined;
  const browserSetupFilePath = normalize(
    fileURLToPath(import.meta.resolve('@storybook/addon-vitest/internal/setup-file-browser'))
  );

  const storybookTestPlugin: Plugin = {
    name: 'vite-plugin-storybook-test',
    configResolved(config) {
      resolvedProjectRoot = config.root;
    },
    async load(id) {
      const cleanId = normalize(id.split('?')[0]);
      if (cleanId === browserSetupFilePath) {
        if (isCsf4) {
          // In CSF4 (`definePreview`), every CSF4 story file already imports `.storybook/preview`
          // directly, which runs `definePreview()` and populates `globalProjectAnnotations`.
          // Skipping the preview import during setup avoids serializing preview + React DOM before
          // the story file starts loading, so preview, component, and test helpers load in parallel.
          // Any legacy CSF3 story file inside a CSF4 project imports the virtual preview module via
          // `vitestTransform`.
          return dedent`
            import '@storybook/addon-vitest/internal/setup-file';
            import '@storybook/addon-vitest/internal/setup-file.browser.4';

            if (
              globalThis.__STORYBOOK_SET_PROJECT_ANNOTATIONS_CALLED__ &&
              !globalThis.__STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__
            ) {
              const Err = globalThis.__STORYBOOK_PROJECT_ANNOTATIONS_ALREADY_APPLIED_ERROR__;
              throw Err ? new Err() : new Error('Project annotations were already applied via setProjectAnnotations().');
            }

            globalThis.__STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__ = true;
          `;
        }
        cachedBrowserSetupCode ??= generateProjectAnnotationsCode(
          { presets, configDir: finalOptions.configDir } as Parameters<
            typeof generateProjectAnnotationsCode
          >[0],
          resolvedProjectRoot
        ).then(
          (projectAnnotationsCode) => dedent`
            import '@storybook/addon-vitest/internal/setup-file';
            import '@storybook/addon-vitest/internal/setup-file.browser.4';
            import { setProjectAnnotations } from 'storybook/internal/preview-api';
            import { ProjectAnnotationsAlreadyAppliedError } from 'storybook/internal/preview-errors';

            ${projectAnnotationsCode}

            if (
              globalThis.__STORYBOOK_SET_PROJECT_ANNOTATIONS_CALLED__ &&
              !globalThis.__STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__
            ) {
              throw new ProjectAnnotationsAlreadyAppliedError();
            }

            globalThis.__STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__ = false;

            setProjectAnnotations(getProjectAnnotations());

            globalThis.__STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__ = true;
          `
        );
        return cachedBrowserSetupCode;
      }
      return null;
    },
    async transformIndexHtml(html) {
      cachedHtmlSnippets ??= Promise.all([
        presets.apply('frameworkOptions'),
        presets.apply('previewHead'),
        presets.apply('previewBody'),
      ]).then(([frameworkOptions, headHtmlSnippet, bodyHtmlSnippet]) => ({
        frameworkOptions,
        headHtmlSnippet: headHtmlSnippet as string | undefined,
        bodyHtmlSnippet: bodyHtmlSnippet as string | undefined,
      }));
      const { frameworkOptions, headHtmlSnippet, bodyHtmlSnippet } = await cachedHtmlSnippets;

      return html
        .replace(
          '</head>',
          `<script>window.FRAMEWORK_OPTIONS = ${JSON.stringify(frameworkOptions)};</script>${headHtmlSnippet ?? ''}</head>`
        )
        .replace('<body>', `<body>${bodyHtmlSnippet ?? ''}`);
    },
    async config(nonMutableInputConfig, { mode }) {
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
      // Vitest resolves the story globs below against the root this plugin returns (via
      // `viteFinal`), not the root it was invoked with. When those differ — a Vitest config
      // above `configDir/..`, as in a monorepo — relativizing against the invoking root points
      // every glob outside the project and silently matches no files.
      finalOptions.vitestRoot =
        testConfig?.dir ||
        testConfig?.root ||
        viteConfigFromStorybook.root ||
        nonMutableInputConfig.root ||
        process.cwd();

      const includeStories = stories
        .map((story) => {
          let storyPath;

          if (typeof story === 'string') {
            storyPath = story;
          } else {
            storyPath = `${story.directory}/${story.files ?? DEFAULT_FILES_PATTERN}`;
          }

          return join(finalOptions.configDir, storyPath);
        })
        .map((story) => {
          return relative(finalOptions.vitestRoot, story);
        });

      finalOptions.includeStories = includeStories;
      storyFileMatchers = includeStories.map((glob) => createGlobMatcher(glob));

      const projectId = oneWayHash(finalOptions.configDir);

      userApiPermissions = getUserApiPermissions(testConfig);

      const corePreviewAnnotationsStub = fileURLToPath(
        import.meta.resolve('@storybook/addon-vitest/internal/stubs/core-preview-annotations')
      );
      const emptyModuleStub = fileURLToPath(
        import.meta.resolve('@storybook/addon-vitest/internal/stubs/empty-module')
      );
      const instrumenterStub = fileURLToPath(
        import.meta.resolve('@storybook/addon-vitest/internal/stubs/instrumenter')
      );
      const loadTestingLibraryStub = fileURLToPath(
        import.meta.resolve('@storybook/addon-vitest/internal/stubs/load-testing-library')
      );
      const storybookTestStub = fileURLToPath(
        import.meta.resolve('@storybook/addon-vitest/internal/stubs/storybook-test')
      );

      const docsOptimizeDeps = new Set([
        '@storybook/addon-docs',
        '@storybook/addon-docs/blocks',
        '@storybook/addon-docs > @mdx-js/react',
      ]);
      const filteredOptimizeViteDeps = optimizeViteDeps.filter((dep) => {
        if (dep.endsWith('/preview/runtime.js') || dep.endsWith('\\preview\\runtime.js')) {
          return false;
        }
        if (finalOptions.disableAddonDocs && docsOptimizeDeps.has(dep)) {
          return false;
        }
        return true;
      });
      const previewConfigPath = getInterpretedFile(join(finalOptions.configDir, 'preview'));

      const baseConfig: Omit<ViteUserConfig, 'plugins'> = {
        cacheDir: resolvePathInStorybookCache('sb-vitest', projectId),
        resolve: {
          alias: [
            // Skip preview-UI-only core annotations (measure, backgrounds, highlight, outline,
            // server-only docgen/story-docs) in story tests so Vite never bundles or evaluates
            // them into test iframes.
            {
              find: 'storybook/internal/csf/preview-annotations',
              replacement: corePreviewAnnotationsStub,
            },
            // The interactions panel instrumenter is a no-op in Vitest browser mode; stubbing it
            // keeps telejson/lodash/stringify (~120 KB) out of every test iframe.
            {
              find: /^storybook\/internal\/instrumenter$/,
              replacement: instrumenterStub,
            },
            // Reuse Vitest's already-loaded `expect` (extended with jest-dom matchers) instead of
            // bundling a second copy of Chai and @vitest/expect inside `storybook/test`.
            {
              find: /^storybook\/test$/,
              replacement: storybookTestStub,
            },
            // Load the pre-bundled `storybook/test` chunk when a play function runs in a story
            // file that did not import `storybook/test` statically, avoiding extra chunk splits.
            {
              find: /^storybook\/internal\/test\/load-testing-library$/,
              replacement: loadTestingLibraryStub,
            },
            // Story tests run via portable stories (`composeStory`), not Storybook's browser UI
            // shell (`PreviewWeb`, `StoryStore`, `DocsContext`, `WebView`).
            {
              find: /^storybook\/(?:internal\/)?preview-api$/,
              replacement: 'storybook/internal/preview-api/portable',
            },
            // Docgen plugins are stripped in story tests, so argtypes extraction has nothing to
            // extract and would otherwise pull react-element-to-jsx-string + docs-tools into every
            // story frame.
            {
              find: '@storybook/react/entry-preview-argtypes',
              replacement: emptyModuleStub,
            },
            ...(finalOptions.disableAddonDocs
              ? [
                  {
                    find: '@storybook/addon-docs/preview',
                    replacement: emptyModuleStub,
                  },
                  {
                    find: '@storybook/react/entry-preview-docs',
                    replacement: emptyModuleStub,
                  },
                ]
              : []),
          ],
        },
        test: {
          expect: { requireAssertions: false },

          onStackTrace: (error, frame) => {
            if (isStorybookInternalFrame(frame.file)) {
              return false;
            }
            return nonMutableInputConfig.test?.onStackTrace?.(error, frame) ?? true;
          },

          setupFiles: ['@storybook/addon-vitest/internal/setup-file-with-project-annotations'],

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

          include: [...includeStories, ...getComponentTestPaths()],
          exclude: [
            ...(nonMutableInputConfig.test?.exclude ?? []),
            join(relative(finalOptions.vitestRoot, process.cwd()), '**/*.mdx').replaceAll(sep, '/'),
          ],

          browser: {
            // A story without a viewport runs at this size, so the frame of every story file starts
            // at it. Otherwise each file starts at Vitest's default and has to be resized first.
            viewport: DEFAULT_VIEWPORT_DIMENSIONS,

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
          // Scan the story globs and preview file up front so component deps (e.g. CJS/UI libs
          // imported by stories) are optimized before workers start, preventing mid-run dep
          // reloads without building a StoryIndexGenerator.
          entries: [...includeStories, ...(previewConfigPath ? [previewConfigPath] : [])],
          include: [
            ...filteredOptimizeViteDeps,
            '@storybook/addon-vitest/internal/setup-file',
            ...(nonMutableInputConfig.test?.browser?.enabled
              ? ['@storybook/addon-vitest/internal/setup-file.browser.4']
              : []),
            '@storybook/addon-vitest/internal/test-utils',
            'storybook/test',
            // Keep jest-dom as its own small pre-bundled chunk (~64 KB) because `@adobe/css-tools`
            // defines `atimport()`, which matches Vitest's `/import\s*\(/` mocker check. Keeping both
            // `jest-dom` and `dom` separate stops Rolldown from merging `@testing-library/dom` into
            // `jest-dom` and triggering Vitest's mocker AST parse on a 380 KB chunk.
            'storybook/internal/test/jest-dom',
            'storybook/internal/test/dom',
            ...(frameworkName?.includes('react') || frameworkName?.includes('nextjs')
              ? ['react-dom/test-utils']
              : []),
          ],
          // Vitest only excludes these when coverage is enabled at startup. Storybook can enable
          // coverage later, and without this Vite would optimize them mid-run and reload the tests.
          // Excluding `@storybook/addon-docs` when docs are disabled stops Vite's dep scanner from
          // pre-bundling docs blocks, emotion, and syntax-highlighter into `sb-vitest/deps`.
          exclude: [
            '@vitest/coverage-v8/browser',
            '@vitest/coverage-istanbul',
            ...(finalOptions.disableAddonDocs ? ['@storybook/addon-docs'] : []),
          ],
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
      context.vitest.config.coverage.exclude.push('storybook-static');

      const isBrowserModeEnabled = context.project.config.browser?.enabled === true;

      // Storybook has to start Vitest in watch mode, and in watch mode Vitest runs half as many
      // test files in parallel as `vitest run` does (one instead of three on four cores, with
      // Vitest 4). A run that Storybook starts is a batch like `vitest run`, so it gets the same
      // parallelism.
      if (isVitestStorybook && context.vitest.config.watch && !hasUserParallelism(context)) {
        context.project.config.maxWorkers = getRunModeMaxWorkers();
      }

      if (isBrowserModeEnabled) {
        const baseSetupSpecifier =
          '@storybook/addon-vitest/internal/setup-file-with-project-annotations';
        const baseSetupFile = fileURLToPath(import.meta.resolve(baseSetupSpecifier));
        const browserSetupFile = fileURLToPath(
          import.meta.resolve('@storybook/addon-vitest/internal/setup-file-browser')
        );

        const existingIndex = context.project.config.setupFiles.findIndex(
          (file) => file === baseSetupFile || file === baseSetupSpecifier
        );
        if (existingIndex !== -1) {
          context.project.config.setupFiles[existingIndex] = browserSetupFile;
        } else if (!context.project.config.setupFiles.includes(browserSetupFile)) {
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

      // NOTE: we start telemetry immediately but do not wait on it. Typically it should complete
      // before the tests do. If not we may miss the event, we are OK with that.
      telemetry(
        'test-run',
        {
          runner: 'vitest',
          watch: context.vitest.config.watch,
          coverage: !!context.vitest.config.coverage?.enabled,
        },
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
      const relativeId = relative(finalOptions.vitestRoot, id);

      if (storyFileMatchers.some((isMatch) => isMatch(relativeId))) {
        return vitestTransform({
          code,
          fileName: id,
          configDir: finalOptions.configDir,
          tagsFilter: finalOptions.tags,
          stories: storiesGlobs,
          previewLevelTags,
          isCsf4Project: isCsf4,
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
