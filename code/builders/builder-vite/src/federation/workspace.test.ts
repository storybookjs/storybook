import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type FederationProviderWatcher,
  startFederationWorkspace as experimental_devServer,
  federationRefs as refs,
} from 'storybook/internal/core-server';
import { watchFederationProvider } from './provider.ts';

describe('static workspace projects', () => {
  let root: string;
  let server: ReturnType<typeof createServer>;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'workspace-'));
    server = createServer();
    await mkdir(join(root, 'manifests'));
    await writeFile(join(root, 'index.json'), JSON.stringify({ v: 5, entries: {} }));
    await writeFile(
      join(root, 'iframe.html'),
      '<body><script type="importmap" id="storybook-importmap">{"imports":{"ui":"./installed.js"}}</script></body>'
    );
    await writeFile(
      join(root, 'manifests/federation.json'),
      JSON.stringify({ version: 1, dependencies: { ui: { version: '1' } }, shared: {} })
    );
  });
  afterEach(async () => {
    server.emit('close');
    await rm(root, { recursive: true, force: true });
  });
  function setup(ids: string[], enabled = true) {
    const config = {
      experimental_federationProvider: watchFederationProvider,
      features: { experimental_federation: enabled },
      projects: ids.map((id) => ({ id, staticDir: root })),
      overrides: { ui: join(root, 'missing') },
    };
    const options = {
      port: 6007,
      presetsList: [],
      presets: { apply: (key: keyof typeof config) => config[key] },
    } as unknown as Parameters<typeof experimental_devServer>[1];
    return {
      config,
      start: () =>
        experimental_devServer(
          { server } as unknown as Parameters<typeof experimental_devServer>[0],
          options
        ),
      read: () => refs({}, options),
    };
  }
  it('scopes refs to the active manager and starts the provider only on story selection', async () => {
    const workspace = setup(['Shop']);
    await workspace.start();
    const ref = (await workspace.read())?.shop;
    if (!ref || !('url' in ref)) throw new TypeError('Missing shop ref');
    const { url } = ref;
    expect(await setup([]).read()).toEqual({});
    const headers = { Origin: 'http://localhost:6007' };
    const index = await fetch(url + '/index.json', { headers });
    expect(index.headers.get('access-control-allow-origin')).toBe(headers.Origin);
    expect(
      (await fetch(url + '/index.json', { headers: { Origin: 'http://localhost:6008' } })).status
    ).toBe(403);
    expect((await fetch(url + '/iframe.html', { headers })).status).toBe(403);
    expect(await (await fetch(url + '/iframe.html')).text()).toContain('Building provider');
    expect(await (await fetch(url + '/iframe.html?id=selected')).text()).toContain('Build failed');
    server.emit('close');
    expect(await workspace.read()).toEqual({});
    await vi.waitFor(async () => expect(fetch(url + '/index.json')).rejects.toThrow());
  });
  it('starts one lazy provider for two static projects and stops it once', async () => {
    const workspace = setup(['shop', 'cart']);
    const dir = join(root, 'cart');
    await mkdir(join(dir, 'manifests'), { recursive: true });
    for (const file of ['index.json', 'iframe.html', 'manifests/federation.json']) {
      await copyFile(join(root, file), join(dir, file));
    }
    workspace.config.projects[1].staticDir = dir;
    const stop = vi.fn(async () => {});
    const watch = vi.fn<FederationProviderWatcher>(async (_, ready) => {
      ready({
        name: 'ui',
        version: '1',
        requirements: {},
        files: new Map([['index.js', 'shared']]),
      });
      return stop;
    });
    workspace.config.experimental_federationProvider = watch;
    await workspace.start();
    const projects = Object.values((await workspace.read()) ?? {});
    expect(projects).toHaveLength(2);
    expect(watch).not.toHaveBeenCalled();
    await Promise.all(
      projects.map(async (ref) => {
        if (!('url' in ref)) throw new TypeError('Missing preview URL');
        await fetch(ref.url + '/iframe.html?id=selected');
        expect(await (await fetch(ref.url + '/__federation/0/index.js')).text()).toBe('shared');
      })
    );
    expect(watch).toHaveBeenCalledTimes(1);
    server.emit('close');
    await vi.waitFor(() => expect(stop).toHaveBeenCalledTimes(1));
  });
  it('rejects case-insensitive collisions and reserved project IDs', async () => {
    await expect(setup(['Shop', 'shop']).start()).rejects.toThrow('Duplicate project');
    await expect(setup(['local']).start()).rejects.toThrow('Invalid project');
  });
  it('leaves refs untouched when disabled', async () => {
    const workspace = setup(['shop'], false);
    await workspace.start();
    expect(await workspace.read()).toEqual({});
  });
});
