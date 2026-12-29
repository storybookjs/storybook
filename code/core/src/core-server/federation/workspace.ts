import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

import { logger } from 'storybook/internal/node-logger';
import { FEDERATION_INDEX_INVALIDATED } from 'storybook/internal/core-events';
import type { PresetPropertyFn, StorybookConfigRaw } from 'storybook/internal/types';

import { createWorkspaceIndexer, discoverProjects, type Project } from './registry.ts';
import { registerLocalProject } from './local-preview.ts';
import { ProviderBuilderError, type WatchProvider } from './provider.ts';
import { shareWorkspaceProviders } from './shared-provider.ts';
import { readStaticIndex } from './static-index.ts';
import { startStaticPreview } from './static-preview.ts';

type Refs = NonNullable<StorybookConfigRaw['refs']>;
// Preset invocations get fresh options objects but share the loaded presets list for one manager.
const workspaces = new WeakMap<object, Refs>();

export const refs: PresetPropertyFn<'refs', StorybookConfigRaw> = (existing, options) => {
  const projects = options.presetsList && workspaces.get(options.presetsList);
  if (!projects) return existing;
  for (const key of Object.keys(existing ?? {}))
    assert(!Object.hasOwn(projects, key.toLowerCase()), `Duplicate project ID "${key}"`);
  return { ...existing, ...projects };
};

// A manager-only root has no preview builder. Load just the provider hook on first substitution.
function workspaceViteProvider(configDir: string): WatchProvider {
  async function load() {
    const require = createRequire(resolve(configDir, 'main.js'));
    try {
      const preset = require.resolve('@storybook/builder-vite/preset');
      const { experimental_federationProvider } = await import(pathToFileURL(preset).href);
      const watch: WatchProvider = await experimental_federationProvider();
      assert(typeof watch === 'function', 'Missing federation provider');
      return watch;
    } catch (cause) {
      const error = new ProviderBuilderError(
        'Install a matching @storybook/builder-vite and Vite in the workspace root to substitute static dependencies.',
        { cause }
      );
      logger.warn(error.message + ' ' + String(cause));
      throw error;
    }
  }
  let pending: Promise<WatchProvider> | undefined;
  return async (...args) => {
    const watch = await (pending ??= load());
    return watch(...args);
  };
}

export const experimental_devServer: PresetPropertyFn<
  'experimental_devServer',
  StorybookConfigRaw
> = async (app, options) => {
  const { presets, presetsList, port } = options;
  const features = await presets.apply('features');
  if (!features?.experimental_federation || !app || !presetsList || options.previewOnly) return app;
  const projects = await presets.apply('projects');
  if (!projects?.length) return app;
  const overrides = (await presets.apply('overrides')) ?? {};
  const federation = await presets.apply('federation');
  const inspect = createWorkspaceIndexer(federation?.indexConcurrency);
  const builder =
    (await presets.apply<WatchProvider | undefined>('experimental_federationProvider')) ??
    (options.workspaceOnly ? workspaceViteProvider(options.configDir) : undefined);
  const watchProvider = builder && shareWorkspaceProviders(builder);
  const entries: Refs = Object.create(null);
  const previews: { close: () => Promise<void> }[] = [];
  const controller = new AbortController();
  const order = new Map<string, number[]>();
  let complete = false;
  let failure: string | undefined;
  async function dispose() {
    controller.abort();
    workspaces.delete(presetsList!);
    await Promise.all(previews.map((p) => p.close()));
  }
  function publishError(id: string, title: string, error: unknown) {
    if (controller.signal.aborted) return;
    const message = 'Project "' + id + '": ' + String(error);
    logger.warn(message);
    const path = '/__federation/local/' + id;
    app!.get(path + '/index.json', (_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ indexError: { message } }));
    });
    entries[id] = { title, url: '.' + path };
  }

  async function publish(project: Project, rank: number[]) {
    const { id, title } = project;
    order.set(id, rank);
    try {
      if ('failure' in project) return publishError(id, title, project.failure);
      if ('root' in project) {
        const local = registerLocalProject(
          app!,
          id,
          project.root,
          project.index,
          overrides,
          federation,
          project.specifiers ?? [],
          inspect,
          () => options.channel.emit(FEDERATION_INDEX_INVALIDATED, id)
        );
        previews.push(local);
        entries[id] = { title, url: local.url };
        return;
      }
      const { staticDir } = project;
      const index = await readStaticIndex(staticDir);
      if ('error' in index) return publishError(id, title, index.error);
      const metadata = await readFile(
        resolve(staticDir, 'manifests/federation.json'),
        'utf8'
      ).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
      const dependencies = metadata ? JSON.parse(metadata).dependencies : {};
      const preview = await startStaticPreview({
        staticDir,
        indexFile: index.file,
        features,
        lazy: true,
        watchProvider,
        managerOrigins: ['localhost', '127.0.0.1', '[::1]'].map((host) => `http://${host}:${port}`),
        overrides: Object.fromEntries(
          Object.entries(overrides)
            .filter(([name]) => Object.hasOwn(dependencies, name))
            .map(([name, path]) => [name, { root: resolve(path), federation }])
        ),
      });
      if (controller.signal.aborted) return preview.close();
      previews.push(preview);
      entries[id] = { title, url: preview.origin };
    } catch (error) {
      publishError(id, title, error);
    }
  }

  // Only publish the public ref metadata. Source paths and index data stay on their existing routes.
  app.get('/__federation/projects.json', async (req, res) => {
    const target = new URL(req.url!, 'http://localhost').searchParams.get('target');
    const prioritized = target && inspect.prioritize(target);
    // Give a deep link one short head start without blocking discovery on a slow project.
    if (prioritized) await Promise.race([prioritized.catch(() => {}), delay(750)]);
    const refs = Object.keys(entries)
      .sort((a, b) => {
        const left = order.get(a)!;
        const right = order.get(b)!;
        for (let i = 0; i < Math.min(left.length, right.length); i++) {
          if (left[i] !== right[i]) return left[i] - right[i];
        }
        return left.length - right.length;
      })
      .map((id) => ({ id, ...entries[id] }));
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ refs, complete, failure }));
  });
  app.server.once('close', dispose);
  void discoverProjects(process.cwd(), projects, inspect, { signal: controller.signal, publish })
    .then((registry) => {
      if (controller.signal.aborted) return;
      // An overlapping nested glob can reveal an earlier path after the first publication.
      const sorted: Refs = Object.create(null);
      registry.forEach(({ id, title }, position) => {
        order.set(id, [position]);
        const entry = entries[id];
        if ('url' in entry) entry.title = title;
        sorted[id] = Object.assign(entry, { isProject: true });
      });
      workspaces.set(presetsList, sorted);
    })
    .catch((error) => {
      if (controller.signal.aborted) return;
      failure = String(error);
      logger.warn(failure);
    })
    .finally(() => {
      complete = true;
    });
  return app;
};
