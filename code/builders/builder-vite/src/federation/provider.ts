import assert from 'node:assert/strict';
import { rmSync, watch } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

import type {
  FederationProvider as Provider,
  FederationProviderOptions,
} from 'storybook/internal/core-server';
import { logger } from 'storybook/internal/node-logger';
import type { InlineConfig, Plugin } from 'vite';

import { federationRange } from './range.ts';
import { federationPackageName } from './specifier.ts';

type Options = FederationProviderOptions & {
  vite?: Pick<InlineConfig, 'root' | 'plugins' | 'resolve' | 'css' | 'define'>;
};

function browserEntry(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    for (const [key, target] of Object.entries(value)) {
      if (['browser', 'import', 'module', 'production', 'default'].includes(key)) {
        const path = browserEntry(target);
        if (path) return path;
      }
    }
  }
}

export async function resolveProvider(
  root: string,
  federation: Options['federation'],
  specifier?: string
) {
  const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  const {
    name: owner,
    version,
    peerDependencies: peers = {},
    peerDependenciesMeta: meta = {},
  } = pkg;
  assert(owner && version, 'Federation providers require a package name and version');
  const name = specifier ?? owner;
  assert(
    federationPackageName(name) === owner,
    `Expected federation provider "${name}" at ${root}, found "${owner}"`
  );
  const subpath = name.slice(owner.length);
  const config = federation?.provides?.[name];
  const entry =
    config?.entry ??
    (subpath
      ? browserEntry(pkg.exports?.['.' + subpath])
      : pkg.exports
        ? browserEntry(pkg.exports['.'] ?? pkg.exports)
        : (pkg.module ?? pkg.main));
  assert(entry, `Set federation.provides["${name}"].entry to a browser entry point`);
  const shared = new Set(config?.shared ?? Object.keys(peers));
  // The consumer may already bundle release CSS. Only add a separate sheet by request.
  const styles = config?.styles;
  if (!styles && !subpath) {
    const release = browserEntry(pkg.exports?.['./styles.css']) ?? pkg.style;
    if (typeof release === 'string') {
      logger.info(
        `Federation: skipping extra stylesheet ${release} for ${name}. Set federation.provides["${name}"].styles to include it. CSS imported by the entry is still bundled.`
      );
    }
  }
  const peerRange = (id: string) => federationRange(root, id, peers[id] ?? '*');
  const path = relative(root, resolve(root, entry));
  const entryPath =
    isAbsolute(path) || path === '..' || path.startsWith('..' + sep)
      ? undefined
      : path.split(sep).join('/');
  return { name, version, peerRange, peers, meta, config, entry, entryPath, shared, styles };
}

async function providerConfig(
  { root, features, federation, vite, specifier, additionalSpecifiers = [] }: Options,
  capture: (provider: Provider) => void
): Promise<InlineConfig> {
  assert(
    features?.experimental_federation,
    'Enable features.experimental_federation to build a provider'
  );
  const entries = await Promise.all(
    [specifier, ...additionalSpecifiers].map((id) => resolveProvider(root, federation, id))
  );
  const { name, version, peerRange, peers, meta, config, shared } = entries[0];
  const inputs: Record<string, string> = {};
  const styles = new Set<string>();
  const entryName = (i: number) => (i === 0 ? 'index' : 'entry-' + i);
  for (const [i, item] of entries.entries()) {
    assert(
      item.config?.viteConfig === config?.viteConfig,
      `Use the same viteConfig for ${name} and ${item.name}`
    );
    assert(
      item.shared.size === shared.size && [...item.shared].every((id) => shared.has(id)),
      `Use the same shared dependencies for ${name} and ${item.name}`
    );
    inputs[entryName(i)] = resolve(root, item.entry);
    if (item.styles) styles.add(resolve(root, item.styles));
  }
  // Read the provider's transforms, leaving its release output settings alone.
  const { loadConfigFromFile } = await import('vite');
  const loaded =
    config?.viteConfig === false || vite
      ? undefined
      : await loadConfigFromFile(
          { command: 'build', mode: 'production' },
          config?.viteConfig ? resolve(root, config.viteConfig) : undefined,
          root,
          'silent'
        );
  const { plugins, resolve: resolution, css, define, esbuild } = loaded?.config ?? {};
  const transforms = { plugins, resolve: resolution, css, define, esbuild, ...vite };
  const packageName = (id: string) =>
    id
      .split('/')
      .slice(0, id.startsWith('@') ? 2 : 1)
      .join('/');
  const external = (id: string) => shared.has(id) || shared.has(packageName(id));
  const stylesEntry = resolve(root, '.storybook-federation-styles.js');
  const plugin: Plugin = {
    name: 'storybook:federation-provider',
    enforce: 'post',
    resolveId(id) {
      if (id === stylesEntry) return id;
    },
    load(id) {
      if (id === stylesEntry && styles.size) {
        return [...styles].map((path) => 'import ' + JSON.stringify(path) + ';').join('\n');
      }
    },
    async generateBundle(_, bundle) {
      const files: Provider['files'] = new Map();
      const requirements: Provider['requirements'] = Object.create(null);
      const required = new Set<string>();
      for (const id of shared) {
        if (!meta[id]?.optional) required.add(id);
      }
      for (const file of Object.values(bundle)) {
        files.set(file.fileName, file.type === 'chunk' ? file.code : file.source);
        if (file.type !== 'chunk') continue;
        for (const id of [...file.imports, ...file.dynamicImports]) {
          if (Object.hasOwn(bundle, id)) continue;
          if (!external(id)) this.error(`Unresolved provider import "${id}"`);
          required.add(id);
        }
      }
      for (const id of required) {
        const peer = packageName(id);
        const range = await peerRange(peer);
        assert(range, `Cannot resolve required peer ${peer}@${peers[peer]} for ${name}`);
        requirements[id] = range;
      }
      const output = (i: number) => {
        const fileName = entryName(i) + '.js';
        const chunk = bundle[fileName];
        assert(chunk?.type === 'chunk', `Missing provider entry for ${entries[i].name}`);
        return { fileName, exports: chunk.exports, entry: entries[i].entryPath };
      };
      const additionalEntries = new Map(additionalSpecifiers.map((id, i) => [id, output(i + 1)]));
      capture({
        name,
        version,
        requirements,
        files,
        entry: entries[0].entryPath,
        exports: output(0).exports,
        additionalEntries,
      });
    },
  };
  return {
    ...transforms,
    root: vite?.root ?? root,
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    // A dev manager serves production consumers. Keep JSX imports aligned with their runtime.
    esbuild:
      transforms.esbuild === false
        ? false
        : { jsx: 'automatic', ...transforms.esbuild, jsxDev: false },
    define: { 'process.env.NODE_ENV': '"production"', ...transforms.define },
    plugins: [...(transforms.plugins ?? []), plugin],
    build: {
      write: false,
      cssCodeSplit: false,
      lib: {
        entry: { ...inputs, ...(styles.size ? { styles: stylesEntry } : {}) },
        formats: ['es'],
        cssFileName: 'overlay',
      },
      rollupOptions: {
        external,
        output: { entryFileNames: '[name].js', assetFileNames: '[name][extname]' },
      },
    },
  };
}

/** Build an in-memory browser module and optional CSS without touching the release build. */
export async function buildFederationProvider(options: Options) {
  let provider: Provider | undefined;
  const config = await providerConfig(options, (result) => {
    provider = result;
  });
  const { build } = await import('vite');
  await build(config);
  assert(provider, 'No federation provider output');
  return provider;
}

/** Publish complete revisions only. The caller owns the returned disposal function. */
export async function watchFederationProvider(
  options: Options,
  onReady: (result: Provider) => void,
  onError: (error: unknown) => void
) {
  assert(
    options.features?.experimental_federation,
    'Enable features.experimental_federation to build a provider'
  );
  let stop: (() => Promise<void>) | undefined;
  let revision = 0;
  let pending = Promise.resolve();
  function restart(initial = false) {
    const current = ++revision;
    const fail = (error: unknown) => {
      if (current === revision) onError(error);
    };
    pending = pending
      .then(async () => {
        if (current !== revision) return;
        await stop?.();
        stop = undefined;
        if (current !== revision) return;
        stop = await watchBuild(
          options,
          (provider) => {
            if (current === revision) onReady(provider);
          },
          fail
        );
      })
      .catch((error) => {
        // A failed subscription must reject so the workspace can retry it. Later
        // manifest edits keep the existing subscription alive for the next save.
        if (initial && current === revision) throw error;
        fail(error);
      });
    return pending;
  }

  // Vite fixes entries and external peers at startup. Watch the directory to catch atomic saves.
  const manifest = watch(options.root, (_, file) => {
    if (file === 'package.json') void restart();
  });
  manifest.on('error', onError);
  try {
    await restart(true);
  } catch (error) {
    manifest.close();
    throw error;
  }
  return async () => {
    manifest.close();
    revision++;
    await pending;
    await stop?.();
  };
}

// Signal shutdown can exit before asynchronous watcher disposal. Share one
// listener across all active providers, including concurrent workspace builds.
const activeOutputs = new Set<string>();
function removeOutputs() {
  for (const dir of activeOutputs) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Best effort during process exit.
    }
  }
}

async function watchBuild(
  options: Options,
  onReady: (result: Provider) => void,
  onError: (error: unknown) => void
) {
  let pending: Provider | undefined;
  const config = await providerConfig(options, (result) => {
    pending = result;
  });
  const { build } = await import('vite');
  // Rollup watch writes to disk. Keep partial output away from the provider's release directory.
  const outDir = await mkdtemp(join(tmpdir(), 'storybook-provider-'));
  if (!activeOutputs.size) process.once('exit', removeOutputs);
  activeOutputs.add(outDir);
  const cleanup = async () => {
    await rm(outDir, { recursive: true, force: true });
    activeOutputs.delete(outDir);
    if (!activeOutputs.size) process.off('exit', removeOutputs);
  };
  try {
    const watcher = await build({ ...config, build: { ...config.build, outDir, watch: {} } });
    assert('on' in watcher, 'Expected a Vite build watcher');
    watcher.on('event', (event) => {
      if (event.code === 'ERROR') {
        pending = undefined;
        void event.result?.close();
        onError(event.error);
      } else if (event.code === 'BUNDLE_END' && pending) {
        onReady(pending);
        pending = undefined;
      }
    });
    return async () => {
      try {
        await watcher.close();
      } finally {
        await cleanup();
      }
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
