import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Options } from 'storybook/internal/types';
import { createServer, normalizePath, type HmrContext, type ModuleNode } from 'vite';

import { localFederationPlugin } from './local.ts';

let root: string;
let provider: string;
function options(config: Record<string, unknown> = {}, previewOnly = false) {
  return {
    features: { experimental_federation: true },
    previewOnly,
    presets: { apply: (key: string) => config[key] },
  } as unknown as Options;
}
beforeEach(async () => {
  vi.stubEnv('SB_INTERNAL_FEDERATION_OVERRIDES', undefined);
  root = await mkdtemp(join(await realpath(tmpdir()), 'local-federation-'));
  provider = join(root, 'ui');
  await mkdir(provider);
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: 'consumer', dependencies: { ui: '^1' } })
  );
  await writeFile(
    join(provider, 'package.json'),
    JSON.stringify({
      name: 'ui',
      version: '1.0.0',
      main: './dist.js',
      peerDependencies: { react: '*' },
    })
  );
  await writeFile(join(provider, 'source.js'), 'export default 1');
  await writeFile(join(provider, 'style.css'), 'button {color:red}');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});
it('keeps standalone and unconfigured consumers on their installed dependencies', async () => {
  const overrides = { ui: provider };
  expect(await localFederationPlugin(options({ overrides }), root)).toBeUndefined();
  expect(await localFederationPlugin(options({ overrides }, true), root)).toBeUndefined();
  expect(
    await localFederationPlugin(
      { ...options({ projects: ['app'], overrides }), features: {} },
      root
    )
  ).toBeUndefined();
});
it('reports undeclared dependencies without changing resolution or optimization', async () => {
  const plugin = await localFederationPlugin(
    options({ projects: ['app'], overrides: { other: 'missing' } }),
    root
  );
  const server = await createServer({
    root,
    configFile: false,
    plugins: [plugin],
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const html = await server.transformIndexHtml(
      '/iframe.html',
      '<html><head></head><body></body></html>'
    );
    expect(html).toContain('"packages":[]');
    expect(html).toContain('This project does not declare the dependency.');
    expect(server.config.optimizeDeps.exclude).not.toContain('other');
    expect(await server.environments.client.pluginContainer.resolveId('other')).toBeNull();
  } finally {
    await server.close();
  }
});

it('redirects only the exact package and uses the consumer runtime in a child preview', async () => {
  vi.stubEnv(
    'SB_INTERNAL_FEDERATION_OVERRIDES',
    JSON.stringify({
      overrides: { ui: provider },
      provides: { ui: { entry: 'source.js', styles: 'style.css' } },
    })
  );
  const plugin = await localFederationPlugin(options({}, true), root);
  const server = await createServer({
    root,
    configFile: false,
    plugins: [plugin],
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const html = await server.transformIndexHtml(
      '/iframe.html',
      '<html><head></head><body></body></html>'
    );
    expect(html).toContain('storybook:federation:connect');
    expect(html).toContain('"name":"ui"');
    expect(html).not.toContain(provider);
    expect(html).toContain('"entry":"source.js"');

    expect(server.config.resolve.dedupe).toContain('react');
    expect(server.config.optimizeDeps.exclude).toContain('ui');
    expect(server.config.optimizeDeps.entries).toContain(
      normalizePath(join(provider, 'source.js'))
    );
    const env = server.environments.client;
    expect((await env.pluginContainer.resolveId('ui'))?.id).toBe(
      normalizePath(join(provider, 'source.js'))
    );
    expect(await env.pluginContainer.resolveId('ui/subpath')).toBeNull();
    expect((await env.transformRequest('/ui/source.js'))?.code).toContain('style.css');
  } finally {
    await server.close();
  }
});
it.each([
  ['^1', '^2'],
  ['catalog:', 'catalog:'],
  ['workspace:^1', 'workspace:^2'],
])('reports replacement range %s and shared peer mismatches', async (dependency, requirement) => {
  await writeFile(join(root, 'package.json'), JSON.stringify({ dependencies: { ui: dependency } }));
  await writeFile(join(root, 'pnpm-workspace.yaml'), 'catalog:\n  ui: ^1\n  peer: ^1');
  await writeFile(join(provider, 'pnpm-workspace.yaml'), 'catalog:\n  peer: ^2');

  const peer = join(root, 'node_modules/peer');
  await mkdir(peer, { recursive: true });
  await writeFile(
    join(peer, 'package.json'),
    JSON.stringify({ name: 'peer', version: '1.0.0', main: 'index.js' })
  );
  await writeFile(join(peer, 'index.js'), 'export default 1');
  await writeFile(
    join(provider, 'package.json'),
    JSON.stringify({
      name: 'ui',
      version: '2.0.0',
      main: 'source.js',
      peerDependencies: { peer: requirement, 'absent-peer-for-test': '*' },
    })
  );
  const plugin = await localFederationPlugin(
    options({ projects: ['app'], overrides: { ui: provider } }),
    root
  );
  const server = await createServer({
    root,
    configFile: false,
    plugins: [plugin],
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const html = await server.transformIndexHtml(
      '/iframe.html',
      '<html><head></head><body></body></html>'
    );
    expect(html).toContain('Consumer requests ui@^1, previewing 2.0.0');
    expect(html).toContain('ui requires peer@^2, consumer has 1.0.0');
    expect(html).toContain('Could not verify absent-peer-for-test@*');
  } finally {
    await server.close();
  }
});
it('rejects a mismatched package before serving the workspace', async () => {
  await writeFile(
    join(provider, 'package.json'),
    JSON.stringify({ name: 'wrong', version: '1', main: './index.js' })
  );
  await expect(
    localFederationPlugin(options({ projects: ['app'], overrides: { ui: provider } }), root)
  ).rejects.toThrow('found "wrong"');
});

it('preserves provider CSS when a framework hot update only forwards importers', async () => {
  const plugin = await localFederationPlugin(
    options({ projects: ['app'], overrides: { ui: provider } }),
    root
  );
  const hook = plugin?.handleHotUpdate;
  assert(typeof hook === 'function');
  const update = hook.bind({} as ThisParameterType<typeof hook>);
  const file = normalizePath(join(provider, 'style.css'));
  const css = { id: file, isSelfAccepting: true };
  const importer = { id: normalizePath(join(provider, 'source.js')) };
  const context = {
    file,
    modules: [importer],
    server: { moduleGraph: { getModuleById: vi.fn(() => css) } },
  } as unknown as HmrContext;
  expect(await update(context)).toEqual([importer, css]);
  expect(
    await update({ ...context, modules: [...context.modules, css as ModuleNode] })
  ).toBeUndefined();
  expect(await update({ ...context, file: normalizePath(join(root, 'app.css')) })).toBeUndefined();
  css.isSelfAccepting = false;
  expect(await update(context)).toBeUndefined();
});

it('redirects a single subpath of a declared dependency', async () => {
  const plugin = await localFederationPlugin(
    options({
      projects: ['app'],
      overrides: { 'ui/button': provider },
      federation: { provides: { 'ui/button': { entry: 'source.js' } } },
    }),
    root
  );
  const server = await createServer({
    root,
    configFile: false,
    plugins: [plugin],
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const container = server.environments.client.pluginContainer;
    expect((await container.resolveId('ui/button'))?.id).toBe(
      normalizePath(join(provider, 'source.js'))
    );
    expect(await container.resolveId('ui')).toBeNull();
    expect(await container.resolveId('ui/other')).toBeNull();
  } finally {
    await server.close();
  }
});
