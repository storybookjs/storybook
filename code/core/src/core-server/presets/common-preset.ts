import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import type { Channel } from 'storybook/internal/channels';
import {
  JsPackageManagerFactory,
  type RemoveAddonOptions,
  STORY_FILE_TEST_REGEXP,
  getBabelPresetEnvMajor,
  getDirectoryFromWorkingDir,
  getPreviewBodyTemplate,
  getPreviewHeadTemplate,
  loadEnvs,
  normalizeStories,
  optionalEnvToBoolean,
  removeAddon as removeAddonBase,
} from 'storybook/internal/common';
import { StoryIndexGenerator } from 'storybook/internal/core-server';
import { loadCsf } from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';
import { telemetry } from 'storybook/internal/telemetry';
import {
  type CoreConfig,
  type DocgenProviderDescriptor,
  type Indexer,
  type Options,
  type PresetProperty,
  type PresetPropertyFn,
  type StoryDocsProvider,
  type StorybookConfigRaw,
} from 'storybook/internal/types';

import { OpenServiceServicesAppliedTwiceError } from '../../server-errors.ts';
import {
  registerDocgenService,
  subscribeDocgenToModuleGraphChanges,
} from '../../shared/open-service/services/docgen/server.ts';
import { createDocgenWorkerClient } from '../../shared/open-service/services/docgen/worker/docgen-worker-client.ts';
import { registerModuleGraphService } from '../../shared/open-service/services/module-graph/server.ts';
import {
  registerReviewService,
  subscribeReviewToModuleGraphChanges,
} from '../../shared/open-service/services/review/server.ts';
import {
  registerStoryDocsService,
  subscribeStoryDocsToModuleGraphChanges,
} from '../../shared/open-service/services/story-docs/server.ts';
import { createLocalDocsAccess } from '../../shared/open-service/toolsets/docs/access-local.ts';
import {
  adaptStoryDocsProviderLink,
  normalizeStoryDocsProvider,
  toCallableStoryDocsProvider,
} from '../../shared/open-service/services/story-docs/provider.ts';
import { sourceUrlManifestProvider } from '../../shared/open-service/toolsets/docs/access-provider.ts';
import { registerToolset } from '../../shared/open-service/toolset-registry.ts';
import { createDocsToolset } from '../../shared/open-service/toolsets/docs/definition.ts';
import { createCompositionDocsSources } from '../../shared/open-service/toolsets/docs/multi-source.ts';
import { reviewToolset } from '../../shared/open-service/toolsets/review/definition.ts';
import { createStoriesToolset } from '../../shared/open-service/toolsets/stories/definition.ts';
import { GitDiffProvider } from '../change-detection/GitDiffProvider.ts';
import { getChangeDetectionReadiness } from '../change-detection/readiness.ts';
import { getSyncedStatuses } from '../stores/status.ts';
import { applyServicesPresetOnce } from '../utils/apply-services-preset-once.ts';
import { getPreviewBuilder } from '../utils/get-builders.ts';
import { getRefsFromConfig } from '../utils/get-refs-from-config.ts';
import { loadManifests } from '../utils/manifests/manifests.ts';

import * as pathe from 'pathe';
import { isAbsolute, join } from 'pathe';
import { dedent } from 'ts-dedent';

import { resolvePackageDir } from '../../shared/utils/module.ts';
import { initAIAnalyticsChannel } from '../server-channel/ai-setup-channel.ts';
import { initGhostStoriesChannel } from '../server-channel/ghost-stories-channel.ts';
import { initOpenInEditorChannel } from '../server-channel/open-in-editor-channel.ts';
import { initTelemetryChannel } from '../server-channel/telemetry-channel.ts';
import { initializeChecklist } from '../utils/checklist.ts';
import { defaultFavicon, defaultStaticDirs } from '../utils/constants.ts';
import { initializeSaveStory } from '../utils/save-story/save-story.ts';
import { mapStaticDir, parseStaticDir } from '../utils/server-statics.ts';
import { type OptionsWithRequiredCache, initializeWhatsNew } from '../utils/whats-new.ts';
import { getWsToken } from './wsToken.ts';

const interpolate = (string: string, data: Record<string, string> = {}) =>
  Object.entries(data).reduce((acc, [k, v]) => acc.replace(new RegExp(`%${k}%`, 'g'), v), string);

export const staticDirs: PresetPropertyFn<'staticDirs'> = async (values = []) => [
  ...defaultStaticDirs,
  ...values,
];

export const favicon = async (
  value: string | undefined,
  options: Pick<Options, 'presets' | 'configDir'>
) => {
  if (value) {
    return value;
  }

  const staticDirsValue = await options.presets.apply('staticDirs');

  const statics = staticDirsValue
    ? staticDirsValue.map((dir) => (typeof dir === 'string' ? dir : `${dir.from}:${dir.to}`))
    : [];

  const faviconPaths = statics
    .map((dir) => {
      const results = [];
      const normalizedDir =
        staticDirsValue && !isAbsolute(dir)
          ? getDirectoryFromWorkingDir({
              configDir: options.configDir,
              workingDir: process.cwd(),
              directory: dir,
            })
          : dir;

      const { staticPath, targetEndpoint } = parseStaticDir(normalizedDir);

      // Direct favicon references (e.g. `staticDirs: ['favicon.svg']`)
      if (['/favicon.svg', '/favicon.ico'].includes(targetEndpoint)) {
        results.push(staticPath);
      }
      // Favicon files in a static directory (e.g. `staticDirs: ['static']`)
      if (targetEndpoint === '/') {
        results.push(join(staticPath, 'favicon.svg'));
        results.push(join(staticPath, 'favicon.ico'));
      }

      return results.filter((path) => existsSync(path));
    })
    .reduce((l1, l2) => l1.concat(l2), []);

  if (faviconPaths.length > 1) {
    logger.debug(dedent`
      Looks like multiple favicons were detected. Using the first one.

      ${faviconPaths.join(', ')}
    `);
  }

  return faviconPaths[0] || defaultFavicon;
};

export const babel = async (_: unknown, options: Options) => {
  const { presets } = options;
  const babelDefault = ((await presets.apply('babelDefault', {}, options)) ?? {}) as Record<
    string,
    any
  >;

  const presetConfig: Record<string, unknown> = {
    targets: {
      // This is the same browser supports that we use to bundle our manager and preview code.
      chrome: 100,
      safari: 15,
      firefox: 91,
    },
  };

  const shouldRemoveBugfixes =
    options?.features &&
    'babelRemoveBugfixes' in options.features &&
    options.features.babelRemoveBugfixes;
  if (!shouldRemoveBugfixes) {
    presetConfig.bugfixes = true;
  }

  return {
    ...babelDefault,
    // This override makes sure that we will never transpile babel further down then the browsers that storybook supports.
    // This is needed to support the mount property of the context described here:
    // https://storybook.js.org/docs/writing-tests/interaction-testing#run-code-before-each-story-in-a-file
    overrides: [
      ...(babelDefault?.overrides ?? []),
      {
        include: /\.(story|stories)\.[cm]?[jt]sx?$/,
        presets: [['@babel/preset-env', presetConfig]],
      },
    ],
  };
};

export const title = (previous: string, options: Options) =>
  previous || options.packageJson?.name || false;

export const logLevel = (previous: any, options: Options) => previous || options.loglevel || 'info';

export const previewHead = async (base: any, { configDir, presets }: Options) => {
  const interpolations = await presets.apply<Record<string, string>>('env');
  return getPreviewHeadTemplate(configDir, interpolations);
};

export const env = async () => {
  const { raw } = await loadEnvs({ production: true });
  return raw;
};

export const previewBody = async (base: any, { configDir, presets }: Options) => {
  const interpolations = await presets.apply<Record<string, string>>('env');
  return getPreviewBodyTemplate(configDir, interpolations);
};

export const typescript = () => ({
  check: false,
  // 'react-docgen' faster than `react-docgen-typescript` but produces lower quality results
  reactDocgen: 'react-docgen',
  reactDocgenTypescriptOptions: {
    shouldExtractLiteralValuesFromEnum: true,
    shouldRemoveUndefinedFromOptional: true,
    propFilter: (prop: any) => (prop.parent ? !/node_modules/.test(prop.parent.fileName) : true),
    // NOTE: this default cannot be changed
    savePropValueAsString: true,
  },
});

/** This API is used by third-parties to access certain APIs in a Node environment */
export const experimental_serverAPI = (extension: Record<string, Function>, options: Options) => {
  let removeAddon = removeAddonBase;
  const packageManager = JsPackageManagerFactory.getPackageManager({
    configDir: options.configDir,
  });
  removeAddon = async (id: string, opts: RemoveAddonOptions) => {
    await telemetry('remove', { addon: id, source: 'api' });
    return removeAddonBase(id, { ...opts, packageManager });
  };
  return { ...extension, removeAddon };
};

/**
 * If for some reason this config is not applied, the reason is that likely there is an addon that
 * does `export core = () => ({ someConfig })`, instead of `export core = (existing) => ({
 * ...existing, someConfig })`, just overwriting everything and not merging with the existing
 * values.
 */
export const core = async (existing: CoreConfig, options: Options): Promise<CoreConfig> => ({
  ...existing,
  channelOptions: {
    ...(existing?.channelOptions ?? {}),
    ...(options.configType === 'DEVELOPMENT' ? { wsToken: getWsToken() } : {}),
  },
  disableTelemetry:
    options.disableTelemetry || optionalEnvToBoolean(process.env.STORYBOOK_DISABLE_TELEMETRY),
  enableCrashReports:
    options.enableCrashReports || optionalEnvToBoolean(process.env.STORYBOOK_ENABLE_CRASH_REPORTS),
});

const babelPresetEnvMajor = getBabelPresetEnvMajor();

export const features: PresetProperty<'features'> = async (existing, options) => ({
  ...existing,
  actions: true,
  babelRemoveBugfixes: babelPresetEnvMajor ? babelPresetEnvMajor >= 8 : false,
  backgrounds: true,
  componentsManifest: false,
  experimentalChunkedPreviewRuntime: false,
  experimentalLiveServerSnippets: true,
  controls: true,
  docgenServer: await options.presets.apply('isDocgenProviderEnabled', false),
  highlight: true,
  interactions: true,
  measure: true,
  outline: true,
  menuOnboardingChecklist: true,
  sidebarOnboardingChecklist: true,
  viewport: true,
});

export const csfIndexer: Indexer = {
  test: STORY_FILE_TEST_REGEXP,
  createIndex: async (fileName, options) => {
    const code = (await readFile(fileName, 'utf-8')).toString();
    if (code.trim().length === 0) {
      logger.debug(`The file ${fileName} is empty. Skipping indexing.`);
      return [];
    }
    return loadCsf(code, { ...options, fileName }).parse().indexInputs;
  },
};

export const experimental_indexers: PresetProperty<'experimental_indexers'> = (existingIndexers) =>
  [csfIndexer].concat(existingIndexers || []);

export const frameworkOptions = async (
  _: never,
  options: Options
): Promise<Record<string, any> | null> => {
  const config = await options.presets.apply('framework');

  if (typeof config === 'string') {
    return {};
  }

  if (typeof config === 'undefined') {
    return null;
  }

  return config.options;
};

export const managerHead = async (_: any, options: Options) => {
  const location = join(options.configDir, 'manager-head.html');
  if (existsSync(location)) {
    const contents = readFile(location, { encoding: 'utf8' });
    const interpolations = options.presets.apply<Record<string, string>>('env');

    return interpolate(await contents, await interpolations);
  }

  return '';
};

export const channelToken = async (value: string | undefined) => {
  return value;
};

export const experimental_serverChannel = async (
  channel: Channel,
  options: OptionsWithRequiredCache
) => {
  initAIAnalyticsChannel(channel, options, () => storyIndexGeneratorPromise);
  initializeChecklist(channel, () => storyIndexGeneratorPromise, options.configDir);
  initializeWhatsNew(channel, options);
  initializeSaveStory(channel, options);
  initGhostStoriesChannel(channel, options);
  initOpenInEditorChannel(channel);
  initTelemetryChannel(channel);

  return channel;
};

/**
 * Try to resolve react and react-dom from the root node_modules of the project addon-docs uses this
 * to alias react and react-dom to the project's version when possible If the user doesn't have an
 * explicit dependency on react this will return the existing values Which will be the versions
 * shipped with addon-docs
 */
export const resolvedReact = async (existing: any) => {
  try {
    return {
      ...existing,
      react: resolvePackageDir('react'),
      reactDom: resolvePackageDir('react-dom'),
    };
  } catch (e) {
    return existing;
  }
};

const noStoryDocs: StoryDocsProvider = { extract: async () => undefined };

/**
 * Applies the `experimental_storyDocsProvider` chain and returns the provider in the current
 * `{ extract, printHole? }` shape. The chain is seeded with a callable no-op (see
 * `toCallableStoryDocsProvider`), each preset's contribution is adapted to the next link between
 * preset calls (see `adaptStoryDocsProviderLink` — this is what keeps a legacy function-shaped
 * preset from crashing on a plain-object link, and the other way around). The adapter keeps the
 * previous link when a preset contributes nothing usable, `undefined` included, so the
 * normalization fallback to `noStoryDocs` only guards against hand-written `Presets`
 * implementations that drop the `adaptLink` argument.
 */
async function applyStoryDocsProvider(options: Options): Promise<StoryDocsProvider> {
  const composed = await options.presets.apply(
    'experimental_storyDocsProvider',
    toCallableStoryDocsProvider(noStoryDocs),
    undefined,
    adaptStoryDocsProviderLink
  );
  return normalizeStoryDocsProvider(composed) ?? noStoryDocs;
}

async function getPrintHoleModule(options: Options): Promise<string | undefined> {
  const features = await options.presets.apply('features');
  return features?.docgenServer && features.experimentalLiveServerSnippets
    ? (await applyStoryDocsProvider(options)).printHole
    : undefined;
}

// The manager fills the Code panel itself, so it needs the renderer's hole printer too. The manager
// is built once from its entries and cannot import a module later, which is why the printer module
// is one of them.
export const managerEntries = async (existing: any, options: Options) => {
  const printHoleModule = await getPrintHoleModule(options);
  return [
    pathe.join(resolvePackageDir('storybook'), 'dist/core-server/presets/common-manager.js'),
    ...(existing || []),
    ...(printHoleModule ? [printHoleModule] : []),
  ];
};

async function getHeadlessChangeDetectionAdapter(options: Options) {
  try {
    const core = await options.presets.apply<CoreConfig>('core', {});
    if (!core?.builder) {
      return undefined;
    }
    const resolvedPreviewBuilder =
      typeof core.builder === 'string' ? core.builder : core.builder.name;
    const previewBuilder = await getPreviewBuilder(resolvedPreviewBuilder);
    return await previewBuilder.changeDetectionAdapter?.(options);
  } catch (error) {
    logger.warn('Change detection: adapter initialisation failed');
    logger.debug(error instanceof Error ? (error.stack ?? error.message) : String(error));
    return undefined;
  }
}

// Started from `experimental_devServer`: the attached tools CLI also applies `services`.
const devServerSubscriptions: Array<() => void> = [];

globalThis.STORYBOOK_SERVICES_LOADED = globalThis.STORYBOOK_SERVICES_LOADED ?? false;

export const services = async (_value: void, options: Options): Promise<void> => {
  if (globalThis.STORYBOOK_SERVICES_LOADED) {
    throw new OpenServiceServicesAppliedTwiceError();
  }
  globalThis.STORYBOOK_SERVICES_LOADED = true;

  const getIndex = () =>
    options.presets
      .apply<StoryIndexGenerator>('storyIndexGenerator')
      .then((generator) => generator.getIndex());

  registerModuleGraphService({
    channel: options.channel,
    getIndex,
    workingDir: process.cwd(),
    presets: options.presets,
    getAdapter: () => getHeadlessChangeDetectionAdapter(options),
    getChangeDetectionReadiness,
  });

  const features = await options.presets.apply('features');

  // Toolsets register imperatively alongside their services: addons contribute both from their own
  // `services` hook. The test toolset registers from addon-vitest, which owns the channel it needs.
  const storyIndex = { getIndex };
  const gitDiffProvider = new GitDiffProvider(process.cwd());

  registerToolset(
    createStoriesToolset({
      storyIndex,
      git: {
        getRepoRoot: () => gitDiffProvider.getRepoRoot(),
        getChangedFiles: (since) => gitDiffProvider.getChangedFiles(since),
      },
      changeStatuses: { getAll: getSyncedStatuses },
      // Real paths, because git reports the repo root as one; on Windows the cwd can differ in case.
      storybookDirs: {
        configDir: realpathSync.native(pathe.resolve(options.configDir)),
        getStaticDirs: async () =>
          ((await options.presets.apply('staticDirs')) ?? []).flatMap((staticDir) => {
            try {
              return [realpathSync.native(mapStaticDir(staticDir, options.configDir).staticPath)];
            } catch {
              // A missing directory throws here, and holds no changed files anyway.
              return [];
            }
          }),
        // The story index's own specifiers, so a file matches exactly when the index takes it in.
        getStoriesMatcher: async () => {
          const { specifiers, options: indexOptions } =
            await options.presets.apply<StoryIndexGenerator>('storyIndexGenerator');
          const workingDir = realpathSync.native(indexOptions.workingDir);
          return (file) => {
            const relativePath = pathe.relative(workingDir, file);
            const importPath = relativePath.startsWith('.') ? relativePath : `./${relativePath}`;
            return specifiers.some(({ importPathMatcher }) => importPathMatcher.test(importPath));
          };
        },
      },
    })
  );

  registerReviewService({
    getIndex,
  });
  devServerSubscriptions.push(subscribeReviewToModuleGraphChanges);
  registerToolset(reviewToolset);

  if (features?.docgenServer) {
    const [docgenDescriptors, storyDocsProvider] = await Promise.all([
      options.presets.apply<DocgenProviderDescriptor[]>('experimental_docgenProvider', []),
      applyStoryDocsProvider(options),
    ]);

    // Docgen extraction runs in a long-lived worker so its CPU-bound TypeScript work never starves
    // the dev-server event loop. The worker composes the descriptor chain; here we forward one
    // component to it. When the compiled worker script is unavailable (e.g. running from source
    // without a build) the client is undefined and we skip docgen registration rather than
    // extracting on the main thread.
    const docgenWorker =
      docgenDescriptors.length > 0 ? createDocgenWorkerClient(docgenDescriptors) : undefined;

    if (docgenWorker) {
      registerDocgenService({
        getIndex,
        docgenProvider: (input) => docgenWorker.extract(input.entry),
      });
      devServerSubscriptions.push(() =>
        subscribeDocgenToModuleGraphChanges({
          channel: options.channel,
          getIndex,
          workingDir: process.cwd(),
        })
      );
    }

    // The server's `liveSnippet` query fills snippets for agents and tools, so it needs the
    // renderer's hole printer too. Importing the module the manager bundles registers it here.
    const printHoleModule = features.experimentalLiveServerSnippets
      ? storyDocsProvider.printHole
      : undefined;
    if (printHoleModule) {
      await import(pathToFileURL(printHoleModule).href).catch((error: unknown) => {
        logger.warn(`Story snippets cannot follow the args on the server: ${String(error)}`);
      });
    }

    // Story-docs registers whenever this block runs, docgen only when a worker is available, so
    // docgen registered ⇒ story-docs registered. `createLocalDocsAccess` requires both before
    // reading from the services and degrades to the manifests otherwise, so reordering or gating
    // these registrations cannot make the docs toolset throw — only fall back.
    registerStoryDocsService({
      getIndex,
      storyDocsProvider: storyDocsProvider.extract,
      liveSnippets: features.experimentalLiveServerSnippets,
    });
    devServerSubscriptions.push(() =>
      subscribeStoryDocsToModuleGraphChanges({
        channel: options.channel,
        getIndex,
        workingDir: process.cwd(),
      })
    );
  }

  // Registration-based selection between the docgen services and the inline manifests, shared
  // with addon-mcp's composed local source so both read this Storybook the same way.
  const localDocsAccess = createLocalDocsAccess({
    storyIndex,
    getManifests: () => loadManifests(options.presets),
  });

  // Composed here, not only per MCP request in addon-mcp, so the tools CLI lists every source too.
  const refs = await getRefsFromConfig(options);
  registerToolset(
    createDocsToolset(
      refs.length > 0
        ? {
            sources: createCompositionDocsSources({
              sources: [{ id: 'local', title: 'Local' }, ...refs],
              manifestProvider: sourceUrlManifestProvider,
              localAccess: localDocsAccess,
            }),
          }
        : { docsAccess: localDocsAccess }
    )
  );
};

export const experimental_devServer: PresetPropertyFn<'experimental_devServer'> = async (
  app,
  options
) => {
  await applyServicesPresetOnce(options.presets);
  for (const subscribe of devServerSubscriptions.splice(0)) {
    subscribe();
  }

  return app;
};

// Store the promise (not the result) to prevent race conditions.
// The promise is assigned synchronously, so concurrent calls will share the same initialization.
// This is essentially an async singleton pattern.
let storyIndexGeneratorPromise: Promise<StoryIndexGenerator> | undefined;
export const storyIndexGenerator: PresetPropertyFn<
  'storyIndexGenerator',
  StorybookConfigRaw
> = async (_, options) => {
  if (storyIndexGeneratorPromise) {
    return storyIndexGeneratorPromise;
  }

  storyIndexGeneratorPromise = (async () => {
    const workingDir = process.cwd();
    const configDir = options.configDir;
    const stories = await options.presets.apply('stories');
    const normalizedStories = normalizeStories(stories, {
      configDir,
      workingDir,
    });

    const [indexers, docs, features] = await Promise.all([
      options.presets.apply('experimental_indexers', []),
      options.presets.apply('docs'),
      options.presets.apply('features'),
    ]);

    const generator = new StoryIndexGenerator(normalizedStories, {
      workingDir,
      configDir,
      indexers,
      docs,
      features,
      storySorts: await options.presets.apply('storySorts', []),
    });
    await generator.initialize();
    return generator;
  })();

  return storyIndexGeneratorPromise;
};
