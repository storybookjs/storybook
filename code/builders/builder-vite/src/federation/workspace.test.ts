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
    const routes = new Map<
      string,
      (
        req: { url: string },
        res: { setHeader: () => void; end: (data: string) => void }
      ) => Promise<void>
    >();
    async function request(path: string) {
      let result: unknown;
      await routes.get(path)!(
        { url: path },
        {
          setHeader: vi.fn(),
          end: (data) => {
            result = JSON.parse(data);
          },
        }
      );
      return result;
    }
    return {
      config,
      request,
      start: async () => {
        await experimental_devServer(
          { server, get: routes.set.bind(routes) } as unknown as Parameters<
            typeof experimental_devServer
          >[0],
          options
        );
        if (enabled)
          await vi.waitFor(async () => {
            expect(await request('/__federation/projects.json')).toMatchObject({ complete: true });
          });
      },
      read: () => refs({}, options),
    };
  }
  it('scopes refs to the active manager and starts the provider only on story selection', async () => {
    const workspace = setup(['Shop']);
    await workspace.start();
    const ref = (await workspace.read())?.shop;
    if (!ref || !('url' in ref)) throw new TypeError('Missing shop ref');
    expect(ref).toMatchObject({ isProject: true });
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
  it('exposes project ID errors alongside the working static project', async () => {
    const workspace = setup(['Shop', 'shop', 'local']);
    await workspace.start();
    const result = (await workspace.request('/__federation/projects.json')) as {
      refs: { id: string; url: string }[];
    };
    expect(result.refs).toHaveLength(3);
    expect(result.refs).toContainEqual(
      expect.objectContaining({ id: 'shop', url: expect.stringMatching(/^http:/) })
    );
    const errors = result.refs.filter(({ id }) => id !== 'shop');
    for (const { url } of errors) {
      expect(await workspace.request(url.slice(1) + '/index.json')).toMatchObject({
        indexError: { message: expect.stringMatching(/Duplicate project ID|Invalid project ID/) },
      });
    }
  });
  it('leaves refs untouched when disabled', async () => {
    const workspace = setup(['shop'], false);
    await workspace.start();
    expect(await workspace.read()).toEqual({});
  });
});
