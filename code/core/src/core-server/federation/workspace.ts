import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { FEDERATION_INDEX_INVALIDATED } from 'storybook/internal/core-events';
import type { PresetPropertyFn, StorybookConfigRaw } from 'storybook/internal/types';

import { createWorkspaceIndexer, discoverProjects } from './registry.ts';
import { registerLocalProject } from './local-preview.ts';
import type { WatchProvider } from './provider.ts';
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
  const builder = await presets.apply<WatchProvider | undefined>('experimental_federationProvider');
  const watchProvider = builder && shareWorkspaceProviders(builder);
  const entries: Refs = Object.create(null);
  const previews: { close: () => Promise<void> }[] = [];
  async function dispose() {
    workspaces.delete(presetsList!);
    await Promise.all(previews.map((p) => p.close()));
  }
  try {
    for (const project of await discoverProjects(process.cwd(), projects, inspect)) {
      const { id, title } = project;
      if ('root' in project) {
        const local = registerLocalProject(
          app,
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
        continue;
      }
      const { staticDir } = project;
      const index = await readStaticIndex(staticDir);
      if ('error' in index) {
        // Use the local index route to report a failure without starting a preview.
        const path = '/__federation/local/' + id;
        const message = 'Project "' + id + '": ' + index.error;
        app.get(path + '/index.json', (_req, res) => {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ indexError: { message } }));
        });
        entries[id] = { title, url: '.' + path };
        continue;
      }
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
      previews.push(preview);
      entries[id] = { title: project.title ?? project.id, url: preview.origin };
    }
    workspaces.set(presetsList, entries);
    app.server.once('close', dispose);
    return app;
  } catch (error) {
    await dispose();
    throw error;
  }
};
