import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type FederationProviderWatcher,
  startFederationWorkspace as experimental_devServer,
} from 'storybook/internal/core-server';
import { logger } from 'storybook/internal/node-logger';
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
  function setup(ids: string[], enabled = true, workspaceOnly = false) {
    const config = {
      experimental_federationProvider: workspaceOnly ? undefined : watchFederationProvider,
      features: { experimental_federation: enabled },
      projects: ids.map((id) => ({ id, staticDir: root })),
      overrides: { ui: join(root, 'missing') },
    };
    const options = {
      port: 6007,
      workspaceOnly,
      configDir: join(root, '.storybook'),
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
      read: async () => {
        const path = '/__federation/projects.json';
        if (!routes.has(path)) return {};
        const { refs } = (await request(path)) as {
          refs: { id: string; url: string; title: string }[];
        };
        return Object.fromEntries(refs.map((ref) => [ref.id, ref]));
      },
    };
  }
  it('scopes refs to the active manager and starts the provider only on story selection', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const workspace = setup(['Shop']);
    await workspace.start();
    const ref = (await workspace.read())?.shop;
    if (!ref || !('url' in ref)) throw new TypeError('Missing shop ref');
    expect(ref).toMatchObject({ project: { kind: 'static' } });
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
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Federation build failed for ui:'));
    server.emit('close');
    await vi.waitFor(async () => expect(fetch(url + '/index.json')).rejects.toThrow());
  });
  it.each([undefined, '{invalid', '{}', '{"version":1,"dependencies":{}}'])(
    'keeps the original browsable for an unmatched workspace override with manifest %s',
    async (metadata) => {
      const file = join(root, 'manifests/federation.json');
      if (metadata === undefined) await rm(file);
      else await writeFile(file, metadata);
      const workspace = setup(['shop']);
      const watch = vi.fn<FederationProviderWatcher>();
      workspace.config.experimental_federationProvider = watch;
      await workspace.start();
      const ref = (await workspace.read())?.shop;
      if (!ref || !('url' in ref)) throw new TypeError('Missing shop ref');
      const html = await (await fetch(ref.url + '/iframe.html?id=selected')).text();
      expect(html).toContain('./installed.js');
      expect(html).toContain('"skipped":[{"name":"ui"');
      expect(html).toContain(
        metadata?.includes('dependencies') ? 'does not declare' : 'usage is unknown'
      );
      expect(html).not.toContain('Retry overrides');
      expect(watch).not.toHaveBeenCalled();
    }
  );

  it('loads the workspace provider only when a static override is opened without a framework', async () => {
    const workspace = setup(['shop'], true, true);
    await workspace.start();
    const ref = (await workspace.read())?.shop;
    if (!ref || !('url' in ref)) throw new TypeError('Missing shop ref');
    const { url } = ref;
    expect(await (await fetch(url + '/iframe.html?original=1')).text()).toContain('./installed.js');

    // Install after discovery to catch any attempt to load the builder during startup.
    const builder = join(root, 'node_modules/@storybook/builder-vite');
    await mkdir(builder, { recursive: true });
    await writeFile(
      join(builder, 'package.json'),
      JSON.stringify({ type: 'module', exports: { './preset': './preset.js' } })
    );
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    expect(await (await fetch(url + '/iframe.html?id=selected')).text()).toContain(
      'Install a matching'
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('@storybook/builder-vite'));
    await writeFile(
      join(builder, 'preset.js'),
      `
      export function experimental_federationProvider() {
        return async ({ specifier }, ready) => {
          ready({name: specifier, version: '1', requirements: {}, files: new Map([['index.js', 'replacement']])});
          return async () => {};
        };
      }
    `
    );
    const html = await (await fetch(url + '/iframe.html?id=selected')).text();
    const entry = html.match(/"ui":"(\/__federation\/\d+\/index.js)"/)?.[1];
    expect(entry).toBeDefined();
    expect(await (await fetch(url + entry)).text()).toBe('replacement');
  });

  it('keeps View original available when the workspace has no provider builder', async () => {
    // Prevent fallback to a hoisted builder in the test runner's module search path.
    const builder = join(root, 'node_modules/@storybook/builder-vite');
    await mkdir(builder, { recursive: true });
    await writeFile(join(builder, 'package.json'), JSON.stringify({ exports: {} }));
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const workspace = setup(['shop'], true, true);
    await workspace.start();
    const ref = (await workspace.read())?.shop;
    if (!ref || !('url' in ref)) throw new TypeError('Missing shop ref');
    const html = await (await fetch(ref.url + '/iframe.html?id=selected')).text();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('@storybook/builder-vite'));
    expect(html).toContain('@storybook/builder-vite');
    expect(html).toContain('View original');
    expect(await (await fetch(ref.url + '/iframe.html?original=1')).text()).toContain(
      './installed.js'
    );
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
