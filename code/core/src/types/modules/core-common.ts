// should be node:http, but that caused the ui/manager to fail to build, might be able to switch this back once ui/manager is in the core
import type { ChannelLike } from 'storybook/internal/channels';
import type { FileSystemCache } from 'storybook/internal/common';
import type { StoryIndexGenerator } from 'storybook/internal/core-server';
import type { CsfFile } from 'storybook/internal/csf-tools';
import type { LogLevel } from 'storybook/internal/node-logger';

import type { Server as HttpServer, IncomingMessage, ServerResponse } from 'http';
import type { Server as NetServer } from 'net';
import type { Options as TelejsonOptions } from 'telejson';
import type { PackageJson as PackageJsonFromTypeFest } from 'type-fest';

import type { DocgenProviderDescriptor } from '../../shared/open-service/services/docgen/types.ts';
import type { StoryDocsProvider } from '../../shared/open-service/services/story-docs/types.ts';
import type { SupportedBuilder } from './builders.ts';
import type { SupportedFramework } from './frameworks.ts';
import type { Indexer, StoriesEntry } from './indexer.ts';
import type { SupportedRenderer } from './renderers.ts';
import type { Addon_StorySortParameterV7 } from './addons.ts';

export type {
  DocgenDetail,
  DocgenError,
  DocgenJsDocTags,
  DocgenMiddleware,
  DocgenPayload,
  DocgenProvider,
  DocgenProviderDescriptor,
  DocgenProviderInput,
  DocgenSubcomponent,
  DocgenWorkerModule,
} from '../../shared/open-service/services/docgen/types.ts';
export type {
  StoryDoc,
  StoryDocsById,
  StoryDocsError,
  StoryDocsPayload,
  StoryDocsProvider,
  StoryDocsProviderInput,
  StoryDocsProviderPreset,
} from '../../shared/open-service/services/story-docs/types.ts';

/** ⚠️ This file contains internal WIP types they MUST NOT be exported outside this package for now! */

export type BuilderName = 'webpack5' | '@storybook/builder-webpack5' | string;
export type RendererName = string;

export interface CoreConfig {
  builder?:
    | BuilderName
    | {
        name: BuilderName;
        options?: Record<string, any>;
      };
  renderer?: RendererName;
  disableWebpackDefaults?: boolean;
  channelOptions?: Partial<TelejsonOptions> & {
    wsToken?: string;
    /**
     * WebSocket path the manager and preview connect to. Defaults to `/storybook-server-channel`.
     * Only the browser side honours it: the host serving Storybook must route this path to the
     * server channel.
     */
    wsPath?: string;
  };
  /** Disables the generation of project.json, a file containing Storybook metadata */
  disableProjectJson?: boolean;
  /**
   * Disables Storybook telemetry
   *
   * @see https://storybook.js.org/telemetry
   */
  disableTelemetry?: boolean;

  /** Disables notifications for Storybook updates. */
  disableWhatsNewNotifications?: boolean;
  /**
   * Enable crash reports to be sent to Storybook telemetry
   *
   * @see https://storybook.js.org/telemetry
   */
  enableCrashReports?: boolean;
  /**
   * Configures which hostnames can reach the dev server. Storybook validates the `Host` header of
   * every request, and the `Origin` header of WebSocket connections and MCP requests, against this
   * list. Requests that address Storybook as `localhost` or by the `--host` hostname are always
   * allowed. Set to `true` to disable host validation (insecure and strongly discouraged).
   */
  allowedHosts?: string[] | true;
  /**
   * Enable CORS headings to run document in a "secure context" see:
   * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer#security_requirements
   * This enables these headers in development-mode: Cross-Origin-Opener-Policy: same-origin
   *
   * ```text
   * Cross-Origin-Embedder-Policy: require-corp
   * ```
   */
  crossOriginIsolated?: boolean;
}

interface DirectoryMapping {
  from: string;
  to: string;
}

export interface Presets {
  apply(
    extension: 'typescript',
    config: TypescriptOptions,
    args?: Options
  ): Promise<TypescriptOptions>;
  apply(extension: 'framework', config?: {}, args?: any): Promise<Preset>;
  apply(extension: 'babel', config?: {}, args?: any): Promise<any>;
  apply(extension: 'swc', config?: {}, args?: any): Promise<any>;
  apply(extension: 'entries', config?: [], args?: any): Promise<unknown>;
  apply(extension: 'env', config?: {}, args?: any): Promise<any>;
  apply(extension: 'stories', config?: [], args?: any): Promise<StoriesEntry[]>;
  apply(extension: 'managerEntries', config: [], args?: any): Promise<string[]>;
  apply(extension: 'refs', config?: [], args?: any): Promise<StorybookConfigRaw['refs']>;
  apply(
    extension: 'core',
    config?: StorybookConfigRaw['core'],
    args?: any
  ): Promise<NonNullable<StorybookConfigRaw['core']>>;
  apply(
    extension: 'docs',
    config?: StorybookConfigRaw['docs'],
    args?: any
  ): Promise<NonNullable<StorybookConfigRaw['docs']>>;
  apply(
    extension: 'features',
    config?: StorybookConfigRaw['features'],
    args?: any
  ): Promise<NonNullable<StorybookConfigRaw['features']>>;
  apply(
    extension: 'typescript',
    config?: StorybookConfigRaw['typescript'],
    args?: any
  ): Promise<NonNullable<StorybookConfigRaw['typescript']>>;
  apply(
    extension: 'build',
    config?: StorybookConfigRaw['build'],
    args?: any
  ): Promise<NonNullable<StorybookConfigRaw['build']>>;
  apply(
    extension: 'staticDirs',
    config?: StorybookConfigRaw['staticDirs'],
    args?: any
  ): Promise<StorybookConfigRaw['staticDirs']>;
  apply(extension: 'services', config?: StorybookConfigRaw['services'], args?: any): Promise<void>;
  apply(
    extension: 'experimental_docgenProvider',
    config: DocgenProviderDescriptor[],
    args?: any
  ): Promise<DocgenProviderDescriptor[]>;
  apply(
    extension: 'experimental_storyDocsProvider',
    config: StoryDocsProvider,
    args?: any
  ): Promise<StoryDocsProvider>;

  /** The second and third parameter are not needed. And make type inference easier. */
  apply<T extends keyof StorybookConfigRaw>(extension: T): Promise<StorybookConfigRaw[T]>;
  apply<T>(extension: string, config?: T, args?: unknown): Promise<T>;
}

export interface LoadedPreset {
  name: string;
  preset: any;
  options: any;
}

export type PresetConfig =
  | string
  | {
      name: string;
      options?: unknown;
    };

export interface Ref {
  id: string;
  url: string;
  title: string;
  version: string;
  type?: string;
  disable?: boolean;
}

export interface VersionCheck {
  success: boolean;
  cached: boolean;
  data?: any;
  error?: any;
  time: number;
}

export interface Stats {
  toJson: () => any;
}

export interface BuilderResult {
  totalTime?: ReturnType<typeof process.hrtime>;
  stats?: Stats;
}

/**
 * Builder-supplied module resolution config consumed by Storybook's change-detection
 * dependency graph (and any future module-resolver consumer in core).
 *
 * Shape mirrors a subset of Vite's `resolve.*` options and is intentionally
 * builder-agnostic — webpack/rspack adapters surface the same fields.
 */
export interface ModuleResolveConfig {
  /** Project root (where Storybook is started from). */
  projectRoot: string;
  /**
   * Builder-supplied alias map. Accepts both Vite shapes:
   *   - `Record<string, string>` (object form)
   *   - `Array<{ find: string | RegExp; replacement: string }>` (array form, supports regex)
   *
   * Callers may treat unresolvable specifiers (including unsupported regex aliases) as
   * terminal.
   */
  alias?: Record<string, string> | Array<{ find: string | RegExp; replacement: string }>;
  /**
   * Conditions for package `exports` resolution, as the builder applies them to an ESM import:
   * `import` included and placeholders such as Vite's `development|production` replaced.
   */
  conditions?: string[];
  /**
   * The conditions the builder applies to a CommonJS `require()`, with `require` in place of
   * `import`. Defaults to `conditions`.
   */
  requireConditions?: string[];
}

export type PackageJson = PackageJsonFromTypeFest & Record<string, any>;

// TODO: This could be exported to the outside world and used in `options.ts` file of each `@storybook/APP`
// like it's described in docs/api/new-frameworks.md
export interface LoadOptions {
  packageJson?: PackageJson;
  outputDir?: string;
  configDir?: string;
  cacheKey?: string;
  extendServer?: (server: HttpServer) => void;
  /**
   * URL path prefix Storybook is served from, normalized to start and end with `/`.
   * @default '/'
   */
  basePath?: string;
}

export interface CLIBaseOptions {
  disableTelemetry?: boolean;
  enableCrashReports?: boolean;
  configDir?: string;
  loglevel?: LogLevel;
  logfile?: string | boolean;
  quiet?: boolean;
}

export interface CLIOptions extends CLIBaseOptions {
  port?: number;
  host?: string;
  initialPath?: string;
  exactPort?: boolean;
  https?: boolean;
  sslCa?: string[];
  sslCert?: string;
  sslKey?: string;
  smokeTest?: boolean;
  managerCache?: boolean;
  open?: boolean;
  ci?: boolean;
  versionUpdates?: boolean;
  docs?: boolean;
  test?: boolean;
  debugWebpack?: boolean;
  webpackStatsJson?: string | boolean;
  statsJson?: string | boolean;
  outputDir?: string;
  previewOnly?: boolean;
}

export interface BuilderOptions {
  /** Run the development manager without a root preview. */
  workspaceOnly?: boolean;
  configType?: 'DEVELOPMENT' | 'PRODUCTION';
  cache?: FileSystemCache;
  configDir: string;
  docsMode?: boolean;
  features?: StorybookConfigRaw['features'];
  versionCheck?: VersionCheck;
  disableWebpackDefaults?: boolean;
  serverChannelUrl?: string;
  localAddress?: string;
  networkAddress?: string;
}

export interface StorybookConfigOptions {
  presets: Presets;
  presetsList?: LoadedPreset[];
  channel: ChannelLike;
}

export type Options = LoadOptions &
  StorybookConfigOptions &
  CLIOptions &
  BuilderOptions & { build?: TestBuildConfig };

// A minimal version of Polka's interface to avoid exposing internal implementation details
export type Middleware<T extends IncomingMessage = IncomingMessage> = (
  req: T & IncomingMessage,
  res: ServerResponse,
  next: (err?: string | Error) => Promise<void> | void
) => Promise<void> | void;

export interface ServerApp<T extends IncomingMessage = IncomingMessage> {
  server: NetServer;

  use(pattern: RegExp | string, ...handlers: Middleware<T>[]): this;
  use(...handlers: Middleware<T>[]): this;

  get(pattern: RegExp | string, ...handlers: Middleware<T>[]): this;
  post(pattern: RegExp | string, ...handlers: Middleware<T>[]): this;
  put(pattern: RegExp | string, ...handlers: Middleware<T>[]): this;
  patch(pattern: RegExp | string, ...handlers: Middleware<T>[]): this;
  delete(pattern: RegExp | string, ...handlers: Middleware<T>[]): this;
  head(pattern: RegExp | string, ...handlers: Middleware<T>[]): this;
  options(pattern: RegExp | string, ...handlers: Middleware<T>[]): this;
  connect(pattern: RegExp | string, ...handlers: Middleware<T>[]): this;
  trace(pattern: RegExp | string, ...handlers: Middleware<T>[]): this;
}

export interface Builder<Config, BuilderStats extends Stats = Stats> {
  getConfig: (options: Options) => Promise<Config>;
  start: (args: {
    options: Options;
    startTime: ReturnType<typeof process.hrtime>;
    router: ServerApp;
    server: HttpServer;
    channel: ChannelLike;
  }) => Promise<void | {
    stats?: BuilderStats;
    totalTime: ReturnType<typeof process.hrtime>;
    bail: (e?: Error) => Promise<void>;
  }>;
  build: (arg: {
    options: Options;
    startTime: ReturnType<typeof process.hrtime>;
  }) => Promise<void | BuilderStats>;
  bail: (e?: Error) => Promise<void>;
  corePresets?: string[];
  overridePresets?: string[];
  /**
   * Returns a change-detection adapter the core change-detection service uses to (a) read
   * builder resolve config (alias, root, conditions), and (b) subscribe to file-system events.
   *
   * The dev server calls it with no arguments after `start()`, binding the adapter to the running
   * builder. A consumer without a dev server (the `storybook tools` CLI) passes `options` so the
   * builder can assemble its resolve config headlessly; builders that cannot work headlessly may
   * throw, which the caller treats as "no adapter".
   */
  changeDetectionAdapter?(
    options?: Options
  ): import('../../shared/open-service/services/module-graph/engine/adapters/types.ts').ChangeDetectionAdapter;
}

/** Options for TypeScript usage within Storybook. */
export interface TypescriptOptions {
  /**
   * Enables type checking within Storybook.
   *
   * @default false
   */
  check: boolean;

  /**
   * Disable parsing TypeScript files through compiler.
   *
   * @default false
   */
  skipCompiler: boolean;

  /**
   * The TypeScript package that React and Angular (`@storybook/angular-vite`) docgen load, resolved
   * as if the main config imported it: a package name, a `file:` URL, or a path to the package's
   * folder, absolute or relative to the config directory. Use it when the `typescript` package must stay on
   * TypeScript 6 and TypeScript 7.1 or newer is installed under another name, such as
   * `@typescript/native`.
   *
   * @default 'typescript'
   */
  docgenSpecifier?: string;

  /**
   * Which files server-side docgen (`features.docgenServer`) builds its TypeScript program from.
   * Other files join through imports. The preview file is always one of them.
   *
   * - `'auto'`: the story files (what the `stories` entries match) and the `.d.ts` files outside
   *   `node_modules` of the closest `tsconfig.json`. A `declare module` or `declare global` in a `.ts`
   *   file that neither a story nor the preview file reaches is then not seen.
   * - `'full'`: every file the closest `tsconfig.json` includes, as the editor does.
   * - A path, absolute or relative to the config directory: every file that tsconfig includes, for
   *   every file. A file that it and its project references do not list joins its program.
   *   `@storybook/vue3-vite` sets it from `framework.options.docgen.tsconfig`.
   *
   * Web Components build theirs from the files a story reaches and the `.d.ts` files: they treat
   * `'full'` as `'auto'` and do not start from the preview file.
   *
   * @default 'auto'
   */
  docgenTsconfig?: 'auto' | 'full' | (string & {});
}

export type Preset =
  | string
  | {
      name: string;
      options?: any;
    };

/** An additional script that gets injected into the preview or the manager, */
export type Entry = string;

type CoreCommon_StorybookRefs = Record<
  string,
  | { title: string; url: string; expanded?: boolean; sourceUrl?: string }
  | { disable: boolean; expanded?: boolean }
>;

export type DocsOptions = {
  /** What should we call the generated docs entries? */
  defaultName?: string;
  /** Only show doc entries in the side bar (usually set with the `--docs` CLI flag) */
  docsMode?: boolean;
};

export interface TestBuildFlags {
  /**
   * The package @storybook/blocks will be excluded from the bundle, even when imported in e.g. the
   * preview.
   */
  disableBlocks?: boolean;
  /** Disable specific addons */
  disabledAddons?: string[];
  /** Filter out .mdx stories entries */
  disableMDXEntries?: boolean;
  /** Override autodocs to be disabled */
  disableAutoDocs?: boolean;
  /** Override docgen to be disabled. */
  disableDocgen?: boolean;
  /** Override sourcemaps generation to be disabled. */
  disableSourcemaps?: boolean;
  /** Override tree-shaking (dead code elimination) to be disabled. */
  disableTreeShaking?: boolean;
  /** Minify with ESBuild when using webpack. */
  esbuildMinify?: boolean;
}

export interface TestBuildConfig {
  test?: TestBuildFlags;
}

type Tag = string;

export interface TagOptions {
  /** Visually include or exclude stories with this tag in the sidebar by default */
  defaultFilterSelection?: 'include' | 'exclude' | undefined;
  /** Hide stories with this tag from the sidebar. The filter menu cannot bring them back. */
  hideFromSidebar?: boolean;
  /** Hide stories with this tag from autodocs pages. */
  hideFromAutodocs?: boolean;
  /**
   * Hide this tag from the sidebar filter menu. Stories stay visible unless another option hides
   * them.
   *
   * A hidden tag can still be an active filter through `defaultFilterSelection` or the URL. The menu
   * then shows an active-filter count and no checkbox. Avoid that combination.
   */
  hideFromFilterPanel?: boolean;
}

export type TagsOptions = Record<Tag, Partial<TagOptions>>;

export type ComponentSubcomponentManifest = Pick<
  ComponentManifest,
  | 'name'
  | 'path'
  | 'description'
  | 'import'
  | 'summary'
  | 'jsDocTags'
  | 'error'
  | 'apiDescription'
  | 'renderer'
>;

export interface ComponentManifest {
  id: string;
  path: string;
  name: string;
  description?: string | undefined;
  import?: string | undefined;
  summary?: string | undefined;
  /**
   * API documentation in Markdown format.
   * Prefer ## level headings for sections (Props, Events, Slots, etc.) and TS types for structured data.
   */
  apiDescription?: string | undefined;
  renderer?: string | undefined;
  stories: {
    id: string;
    name: string;
    snippet?: string | undefined;
    description?: string | undefined;
    summary?: string | undefined;
    /** Why the snippet is an incomplete example; see `StoryDoc.warning`. */
    warning?: string | undefined;
    error?: { name: string; message: string };
  }[];
  jsDocTags: Record<string, string[]>;
  subcomponents?: Record<string, ComponentSubcomponentManifest>;
  error?: { name: string; message: string };
}

export interface ComponentsManifest {
  v: number;
  components: Record<string, ComponentManifest>;
  meta?: {
    docgen:
      | 'react-docgen'
      | 'react-docgen-typescript'
      | 'react-component-meta'
      | 'vue-component-meta'
      | 'angular-component-meta'
      | 'compodoc'
      | 'custom-elements-manifest'
      | 'svelte2tsx'
      | 'solid-component-meta'
      | 'astro-docgen';
    durationMs: number;
  };
}

type ManifestName = string;

export type Manifests = { components?: ComponentsManifest } & Record<ManifestName, unknown>;

export type CsfEnricher = (csf: CsfFile, csfSource: CsfFile) => Promise<void>;

/**
 * The feature flags configured under the `features` key in `.storybook/main.ts`.
 *
 * Addons can declare their own feature flags through TypeScript module augmentation:
 *
 * ```ts
 * declare module 'storybook/internal/types' {
 *   interface StorybookFeatures {
 *     myAddonFeature?: boolean;
 *   }
 * }
 * ```
 */
export interface StorybookFeatures {
  /** Enable experimental dependency substitution for static Vite previews. */
  experimental_federation?: boolean;

  /**
   * Enable the integrated viewport addon
   *
   * @default true
   */
  viewport?: boolean;

  /**
   * Enable the integrated highlight addon
   *
   * @default true
   */
  highlight?: boolean;

  /**
   * Enable the integrated backgrounds addon
   *
   * @default true
   */
  backgrounds?: boolean;

  /**
   * Enable the integrated measure addon
   *
   * @default true
   */
  measure?: boolean;

  /**
   * Enable the integrated outline addon
   *
   * @default true
   */
  outline?: boolean;

  /**
   * Enable the integrated controls addon
   *
   * @default true
   */
  controls?: boolean;

  /**
   * Enable the integrated interactions addon
   *
   * @default true
   */
  interactions?: boolean;

  /**
   * Enable the integrated actions addon
   *
   * @default true
   */
  actions?: boolean;

  /**
   * Enable the onboarding checklist sidebar widget
   *
   * @default true
   */
  sidebarOnboardingChecklist?: boolean;

  /**
   * Enable the onboarding guide page in the menu
   *
   * @default true
   */
  menuOnboardingChecklist?: boolean;

  /**
   * @temporary This feature flag is a migration assistant, and is scheduled to be removed.
   *
   * Enable asynchronous component rendering in React renderer
   */
  experimentalRSC?: boolean;

  /**
   * Adds docs story subheadings to the search index.
   *
   * @experimental This feature is in early development and may change significantly in future releases.
   */
  experimentalSearchDocsHeadings?: boolean;

  /**
   * @temporary This feature flag is a migration assistant, and is scheduled to be removed.
   *
   * Set NODE_ENV to development in built Storybooks for better testability and debuggability
   */
  developmentModeForBuild?: boolean;
  /**
   * Only show input controls in Angular.
   *
   * @deprecated On `@storybook/angular-vite`, use the `propsTable` framework option instead:
   *   `'inputs'` for this flag on, `'all'` for it off. Still read by `@storybook/angular`.
   */
  angularFilterNonInputControls?: boolean;

  /**
   * Enable component manifest generation for MCP and other tooling integrations.
   *
   * `@storybook/react`, `@storybook/vue3`, `@storybook/svelte`, and `@storybook/angular-vite` default
   * this to `true`. Frameworks built on these renderers inherit it, such as `@storybook/nextjs`,
   * `@storybook/react-vite`, `@storybook/vue3-vite`, and `@storybook/sveltekit`. Set it to `false`
   * to opt out.
   *
   * @default false // `true` for React, Vue 3, and Svelte frameworks, and `@storybook/angular-vite`
   */
  componentsManifest?: boolean;

  /**
   * Use TypeScript LanguageService (react-component-meta) for extracting React component props
   * instead of react-docgen / react-docgen-typescript.
   *
   * @default false
   * @experimental
   */
  experimentalReactComponentMeta?: boolean;

  /**
   * Enables the new code example generation for React components. You can see those examples when
   * clicking on the "Show code" button in the Storybook UI.
   *
   * We refactored the code examples by reading the actual source file. This should make the code
   * examples a lot faster, more readable and more accurate. They are not dynamic though, it won't
   * change if you change when using the control panel.
   *
   * @default false
   * @experimental This feature is in early development and may change significantly in future releases.
   */
  experimentalCodeExamples?: boolean;

  /**
   * Enable server-side component metadata extraction.
   *
   * When true, Storybook registers the `core/docgen` service in the open-service registry and
   * generates per-component docgen JSON snapshots during static builds. Renderer and addon
   * providers contribute through the `experimental_docgenProvider` preset.
   *
   * @default true when a preset that ships an `experimental_docgenProvider` exports
   *   `isDocgenProviderEnabled`
   */
  docgenServer?: boolean;

  /**
   * Let story snippets follow the controls. With `docgenServer` on, a snippet in the Code panel,
   * Canvas › Show code and the MDX `<Source>` block shows the args a control changed. Set it to
   * `false` to keep snippets static.
   *
   * @default true
   * @experimental
   */
  experimentalLiveServerSnippets?: boolean;

  /**
   * Keep Vite from merging the pre-split preview runtime back into one output chunk.
   *
   * Webpack always serves the chunked `dist/preview` at `/sb-preview`. This flag only
   * affects the Vite production build: Rolldown `maxSize` on Vite 8, and on Vite 5–7
   * Rollup pins each pre-split preview module to its own chunk.
   *
   * @default false
   * @experimental
   */
  experimentalChunkedPreviewRuntime?: boolean;
}

export interface SecurityConfig {
  /**
   * In dev mode, the manager and preview can only be embedded by a website running on localhost.
   * This prevents attacks that hijack a local Storybook embedded in an iframe from a malicious domain.
   * The restriction does not apply in a WebContainer, such as StackBlitz, which shows the dev server
   * in an iframe on its own page.
   *
   * If you need remote Storybooks to compose this Storybook while it is running in dev mode,
   * you may set `insecureRemoteIframeEmbed` to `true`.
   *
   * Built Storybooks can still be embedded and composed without restrictions, and don't need
   * this flag.
   *
   * @default false
   */
  insecureRemoteIframeEmbed?: boolean;

  /**
   * The manager and preview restrict who can communicate with them via `postMessage`. The manager
   * only accepts messages from its own preview iframes. In dev mode, a preview only accepts
   * messages from a manager on localhost, and both send messages only to the expected origin.
   *
   * If you need remote Storybooks to compose this Storybook while it is running in dev mode,
   * you may set `insecureIframeMessaging` to `true`.
   *
   * Built previews accept messages from any origin, so composing a built Storybook doesn't need
   * this flag.
   *
   * @default false
   */
  insecureIframeMessaging?: boolean;
}

/** A development workspace whose stories all belong to child projects. */
export type StorybookWorkspaceConfig = Omit<
  StorybookConfig,
  'framework' | 'stories' | 'features' | 'projects'
> & {
  features: StorybookFeatures & { experimental_federation: true };
  projects: NonNullable<StorybookConfigRaw['projects']>;
};

export interface StorybookConfigRaw {
  /**
   * Sets the addons you want to use with Storybook.
   *
   * @example
   *
   * ```ts
   * addons = ['@storybook/addon-essentials'];
   * addons = [{ name: '@storybook/addon-essentials', options: { backgrounds: false } }];
   * ```
   */
  addons?: Preset[];
  core?: CoreConfig;
  security?: SecurityConfig;
  experimental_manifests?: Manifests;
  experimental_enrichCsf?: CsfEnricher;
  experimental_docgenProvider?: DocgenProviderDescriptor[];
  experimental_storyDocsProvider?: StoryDocsProvider;
  staticDirs?: (DirectoryMapping | string)[];
  logLevel?: string;
  features?: StorybookFeatures;
  /** Project directories, local globs and static builds relative to this project root. */
  projects?: (
    | string
    | { id: string; root: string; title?: string }
    | { id: string; staticDir: string; title?: string }
  )[];
  /** Global names whose user selections are shared across compatible workspace projects. */
  sharedGlobals?: string[];
  /** Local package roots keyed by exact package or subpath imports. */
  overrides?: Record<string, string>;
  /** Workspace indexing and dependency substitution. */
  federation?: {
    /** Maximum simultaneous local index workers. Defaults to half the available CPUs, rounded down, with a minimum of one. */
    indexConcurrency?: number;
    /** Exact imports to expose, such as "ui" or "@org/ui/buttons". */
    dependencies?: string[];
    /** Additional runtime specifiers the consumer must expose, including peer subpaths. */
    shared?: string[];
    /** Provider paths are relative to the package root. Shared packages default to its peers.
     * Set styles to add an extra stylesheet. CSS imported by the entry is included automatically. */
    provides?: Record<
      string,
      { entry?: string; styles?: string; shared?: string[]; viteConfig?: string | false }
    >;
  };

  storySorts?: Addon_StorySortParameterV7[];

  build?: TestBuildConfig;

  stories: StoriesEntry[];

  framework?: Preset;

  typescript?: Partial<TypescriptOptions>;

  refs?: CoreCommon_StorybookRefs;

  // We cannot use a particular Babel type here because we need to support a variety of versions
  babel?: any;

  swc?: any;

  env?: Record<string, string>;

  // We cannot use a particular Babel type here because we need to support a variety of versions
  babelDefault?: any;

  previewAnnotations?: Entry[];

  experimental_indexers?: Indexer[];

  /**
   * Register parsers that extract import edges from non-JS/TS files (e.g. .vue, .svelte).
   * Each parser claims one or more file extensions. Last registration wins on collision.
   * Lazy-load heavy SFC compilers inside the parser body — the function is awaited on first
   * use.
   *
   * Used by Storybook's change-detection dependency graph. May be reused by other consumers
   * in the future (static build, dependency analysis CLIs).
   *
   * @experimental Subject to change before stable release.
   */
  experimental_importParsers?:
    | import('../../shared/open-service/services/module-graph/engine/parser-registry/types.ts').ImportParser[]
    | ((
        existing: import('../../shared/open-service/services/module-graph/engine/parser-registry/types.ts').ImportParser[]
      ) =>
        | import('../../shared/open-service/services/module-graph/engine/parser-registry/types.ts').ImportParser[]
        | Promise<
            import('../../shared/open-service/services/module-graph/engine/parser-registry/types.ts').ImportParser[]
          >);

  storyIndexGenerator?: StoryIndexGenerator;

  experimental_devServer?: ServerApp;

  docs?: DocsOptions;

  previewHead?: string;

  previewBody?: string;

  previewMainTemplate?: string;

  managerHead?: string;

  tags?: TagsOptions;

  services?: void;
}

/**
 * The interface for Storybook configuration in `main.ts` files. This interface is public All values
 * should be wrapped with `PresetValue<>`, though there are a few exceptions: `addons`, `framework`
 */
export interface StorybookConfig {
  /**
   * Sets the addons you want to use with Storybook.
   *
   * @example
   *
   * ```
   * addons = ['@storybook/addon-essentials'];
   * addons = [{ name: '@storybook/addon-essentials', options: { backgrounds: false } }];
   * ```
   */
  addons?: StorybookConfigRaw['addons'];
  core?: PresetValue<StorybookConfigRaw['core']>;
  security?: PresetValue<StorybookConfigRaw['security']>;
  /**
   * Sets a list of directories of static files to be loaded by Storybook server
   *
   * @example
   *
   * ```ts
   * staticDirs = ['./public'];
   * staticDirs = [{ from: './public', to: '/assets' }];
   * ```
   */
  staticDirs?: PresetValue<StorybookConfigRaw['staticDirs']>;
  logLevel?: PresetValue<StorybookConfigRaw['logLevel']>;
  features?: PresetValue<StorybookConfigRaw['features']>;
  projects?: PresetValue<StorybookConfigRaw['projects']>;
  sharedGlobals?: PresetValue<StorybookConfigRaw['sharedGlobals']>;
  overrides?: PresetValue<StorybookConfigRaw['overrides']>;
  federation?: PresetValue<StorybookConfigRaw['federation']>;

  /**
   * Sort the stories in the sidebar. Each sorter is a comparator function, a sort object such as `{
   * order: ['Intro', '*'] }`, or an order array, and breaks the ties of the sorters before it.
   * Presets add their sorters with `(sorters) => [...sorters, sorter]`.
   */
  storySorts?: PresetValue<StorybookConfigRaw['storySorts']>;

  build?: PresetValue<StorybookConfigRaw['build']>;

  /**
   * Tells Storybook where to find stories.
   *
   * @example
   *
   * ```ts
   * stories = ['./src/*.stories.@(j|t)sx?'];
   * stories = async () => [...(await myCustomStoriesEntryBuilderFunc())];
   * ```
   */
  stories: PresetValue<StorybookConfigRaw['stories']>;

  /** Framework, e.g. '@storybook/react-vite', required in v7 */
  framework?: StorybookConfigRaw['framework'];

  /** Controls how Storybook handles TypeScript files. */
  typescript?: PresetValue<StorybookConfigRaw['typescript']>;

  /** References external Storybooks */
  refs?: PresetValue<StorybookConfigRaw['refs']>;

  /** Modify or return babel config. */
  babel?: PresetValue<StorybookConfigRaw['babel']>;

  /** Modify or return swc config. */
  swc?: PresetValue<StorybookConfigRaw['swc']>;

  /** Modify or return env config. */
  env?: PresetValue<StorybookConfigRaw['env']>;

  /** Modify or return babel config. */
  babelDefault?: PresetValue<StorybookConfigRaw['babelDefault']>;

  /** Add additional scripts to run in the preview a la `.storybook/preview.js` */
  previewAnnotations?: PresetValue<StorybookConfigRaw['previewAnnotations']>;

  /** Process CSF files for the story index. */
  experimental_indexers?: PresetValue<StorybookConfigRaw['experimental_indexers']>;

  /** Docs related features in index generation */
  docs?: PresetValue<StorybookConfigRaw['docs']>;

  /**
   * Programmatically modify the preview head/body HTML. The previewHead and previewBody functions
   * accept a string, which is the existing head/body, and return a modified string.
   */
  previewHead?: PresetValue<StorybookConfigRaw['previewHead']>;

  previewBody?: PresetValue<StorybookConfigRaw['previewBody']>;

  /**
   * Programmatically override the preview's main page template. This should return a reference to a
   * file containing an `.ejs` template that will be interpolated with environment variables.
   *
   * @example
   *
   * ```ts
   * previewMainTemplate = '.storybook/index.ejs';
   * ```
   */
  previewMainTemplate?: PresetValue<StorybookConfigRaw['previewMainTemplate']>;

  /**
   * Programmatically modify the preview head/body HTML. The managerHead function accept a string,
   * which is the existing head content, and return a modified string.
   */
  managerHead?: PresetValue<StorybookConfigRaw['managerHead']>;

  /** Configure non-standard tag behaviors */
  tags?: PresetValue<StorybookConfigRaw['tags']>;

  /** Run open-service registration side effects for the server environment. */
  services?: PresetValue<StorybookConfigRaw['services']>;

  /**
   * Provider descriptors for the experimental docgen service. Each registrant appends a
   * structured-clone-safe {@link DocgenProviderDescriptor} (a module specifier) to the accumulated
   * array; core's docgen worker imports and composes them middleware-style off the main thread.
   */
  experimental_docgenProvider?: PresetValue<StorybookConfigRaw['experimental_docgenProvider']>;

  /**
   * Middleware-style provider for the experimental story-docs service. Each registrant receives the
   * previously accumulated provider as its config argument and returns it with its own `extract`,
   * which may delegate to the previous one, and the `printHole` module for the templates it writes.
   */
  experimental_storyDocsProvider?: PresetValue<
    StorybookConfigRaw['experimental_storyDocsProvider']
  >;
}

export type PresetValue<T> = T | ((config: T, options: Options) => T | Promise<T>);

export type PresetProperty<K, TStorybookConfig = StorybookConfigRaw> =
  | TStorybookConfig[K extends keyof TStorybookConfig ? K : never]
  | PresetPropertyFn<K, TStorybookConfig>;

export type PresetPropertyFn<K, TStorybookConfig = StorybookConfigRaw, TOptions = {}> = (
  config: TStorybookConfig[K extends keyof TStorybookConfig ? K : never],
  options: Options & TOptions
) =>
  | TStorybookConfig[K extends keyof TStorybookConfig ? K : never]
  | Promise<TStorybookConfig[K extends keyof TStorybookConfig ? K : never]>;

export interface CoreCommon_ResolvedAddonPreset {
  type: 'presets';
  name: string;
}

export type PreviewAnnotation = string | { bare: string; absolute: string };

export interface CoreCommon_ResolvedAddonVirtual {
  type: 'virtual';
  name: string;
  managerEntries?: string[];
  previewAnnotations?: PreviewAnnotation[];
  presets?: (string | { name: string; options?: any })[];
}

export type CoreCommon_OptionsEntry = { name: string };
export type CoreCommon_AddonEntry = string | CoreCommon_OptionsEntry;
export type CoreCommon_AddonInfo = { name: string; inEssentials: boolean };

export interface CoreCommon_StorybookInfo {
  addons: string[];
  versionSpecifier?: string;
  framework?: SupportedFramework;
  renderer?: SupportedRenderer;
  builder?: SupportedBuilder;
  rendererPackage?: string;
  frameworkPackage?: string;
  builderPackage?: string;
  configDir?: string;
  mainConfig: StorybookConfigRaw;
  mainConfigPath?: string;
  previewConfigPath?: string;
  managerConfigPath?: string;
}

/**
 * Given a generic string type, returns that type but ensures that a string in general is compatible
 * with it. We use this construct to ensure that IDEs can provide better autocompletion for string
 * types. This is, for example, needed for main config fields, where we want to ensure that the user
 * can provide a custom string, but also a string that is compatible with the type.
 *
 * @example
 *
 * ```ts
 * type Framework = CompatibleString<'@storybook/nextjs'>;
 * const framework: Framework = '@storybook/nextjs'; // valid and will be autocompleted const framework: Framework =
 * path.dirname(require.resolve(path.join('@storybook/nextjs', 'package.json'))); // valid
 * ```
 */
export type CompatibleString<T extends string> = T | (string & {});
