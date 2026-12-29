import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startStaticPreview, type FederationProviderWatcher } from 'storybook/internal/core-server';
import { watchFederationProvider } from './provider.ts';

describe('static federation preview', () => {
  let root: string;
  let staticDir: string;
  let preview: Awaited<ReturnType<typeof startStaticPreview>> | undefined;
  const original =
    '<html><head><script type="importmap" id="storybook-importmap">{"imports":{"ui":"./installed.js","react":"./react.js","react-dom":"./dom.js"}}</script><link rel="stylesheet" href="app.css"></head><body></body></html>';
  const options = () => ({
    watchProvider: watchFederationProvider,
    staticDir,
    features: { experimental_federation: true },
    overrides: { ui: { root } },
  });
  const manifest = (react: string) =>
    writeFile(
      join(staticDir, 'manifests/federation.json'),
      JSON.stringify({
        version: 1,
        dependencies: { ui: { version: '1.0.0', range: '^1' } },
        shared: { react, 'react-dom': '19.0.0' },
      })
    );
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'static-preview-'));
    staticDir = join(root, 'static');
    await mkdir(join(staticDir, 'manifests'), { recursive: true });
    await writeFile(join(staticDir, 'iframe.html'), original);
    await writeFile(join(staticDir, 'installed.js'), 'export default "installed"');
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'ui',
        version: '2.0.0',
        main: 'index.js',
        peerDependencies: { react: '^19', 'react-dom': '^19' },
        peerDependenciesMeta: { 'react-dom': { optional: true } },
      })
    );
    await writeFile(join(root, 'index.js'), "import './button.css';export const label='local'");
    await writeFile(join(root, 'button.css'), 'button{color:red}');
    await manifest('19.0.0');
  });
  afterEach(async () => {
    await preview?.close();
    preview = undefined;
    await rm(root, { recursive: true, force: true });
  });

  async function readImports(origin: string): Promise<Record<string, string>> {
    const html = await (await fetch(origin + '/iframe.html')).text();
    return JSON.parse(html.match(/id="storybook-importmap">([^<]+)/)![1]).imports;
  }

  it('explains how to enable overrides without a registered provider builder', async () => {
    preview = await startStaticPreview({ ...options(), watchProvider: undefined });
    expect(preview.status().blocked).toContain('Vite-based root framework');
  });

  it('retries a real Vite startup after the missing config is created', async () => {
    const config = 'missing.config.mjs';
    const server = await startStaticPreview({
      ...options(),
      lazy: true,
      overrides: {
        ui: { root, federation: { provides: { ui: { viteConfig: config } } } },
      },
    });
    preview = server;
    const url = server.origin + '/iframe.html?id=story';
    expect(await (await fetch(url)).text()).toContain('Build failed for ui');
    await writeFile(join(root, config), 'export default {}');
    await (await fetch(url)).text();
    await vi.waitFor(
      async () => expect((await readImports(server.origin)).ui).toContain('/__federation/'),
      { timeout: 5000 }
    );
  }, 10000);

  it('retries failed startups without duplicating healthy watchers or reloading on repeat errors', async () => {
    await writeFile(
      join(staticDir, 'iframe.html'),
      original.replace('"ui":', '"icons":"./icons.js","ui":')
    );
    await writeFile(
      join(staticDir, 'manifests/federation.json'),
      JSON.stringify({
        version: 1,
        shared: {},
        dependencies: { ui: { version: '1' }, icons: { version: '1' } },
      })
    );
    let installed = false;
    const stop = vi.fn(async () => {});
    const watch = vi.fn<FederationProviderWatcher>(async ({ specifier }, ready) => {
      if (specifier === 'icons' && !installed) throw new Error('missing');
      ready({
        name: specifier!,
        version: '1',
        requirements: {},
        files: new Map([['index.js', specifier!]]),
      });
      return stop;
    });
    const server = await startStaticPreview({
      ...options(),
      lazy: true,
      watchProvider: watch,
      overrides: { ui: { root }, icons: { root: join(root, 'icons') } },
    });
    preview = server;
    const url = server.origin + '/iframe.html?id=story';
    expect(await (await fetch(url)).text()).toContain('Build failed for icons');
    const { revision } = server.status();
    expect(await (await fetch(url)).text()).toContain('Build failed for icons');
    expect(server.status().revision).toBe(revision);
    expect(await (await fetch(url + '&original=1')).text()).toContain('./installed.js');
    expect(watch).toHaveBeenCalledTimes(3);
    installed = true;
    const pages = await Promise.all([fetch(url), fetch(url)]);
    for (const page of pages) expect(await page.text()).toContain('"icons":"/__federation/');
    expect(watch.mock.calls.map(([opts]) => opts.specifier)).toEqual([
      'ui',
      'icons',
      'icons',
      'icons',
    ]);
    await server.close();
    preview = undefined;
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('pins delayed chunk and CSS requests to the build that produced the import map', async () => {
    const watch = vi.fn<FederationProviderWatcher>(async () => async () => {});
    preview = await startStaticPreview({ ...options(), watchProvider: watch });
    const { origin } = preview;
    const [, ready, fail] = watch.mock.calls[0];
    const publish = (value: string) =>
      ready({
        name: 'ui',
        version: '1.0.0',
        requirements: {},
        files: new Map([
          ['index.js', "export { label } from './shared.js'"],
          ['shared.js', `export const label = '${value}'`],
          ['overlay.css', `button { color: ${value} }`],
        ]),
      });
    publish('red');
    const first = new URL((await readImports(origin)).ui, origin);
    publish('blue');
    const second = new URL((await readImports(origin)).ui, origin);
    expect(second.href).not.toBe(first.href);
    for (const file of ['shared.js', 'overlay.css']) {
      expect(await (await fetch(new URL(file, first))).text()).toContain('red');
      expect(await (await fetch(new URL(file, second))).text()).toContain('blue');
    }
    fail(new Error('syntax'));
    expect((await readImports(origin)).ui).toBe(second.pathname);
    publish('green');
    expect((await fetch(first)).status).toBe(404);
    expect((await fetch(second)).ok).toBe(true);
    expect(await (await fetch(new URL('shared.js', second))).text()).toContain('blue');
  });

  it('serves one stateful module graph for a root and subpath and validates each export', async () => {
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'ui',
        version: '1.0.0',
        type: 'module',
        exports: { '.': './index.js', './counter': './counter.js' },
      })
    );
    await writeFile(join(root, 'state.js'), 'export const state = { count: 0 }');
    await writeFile(
      join(root, 'index.js'),
      "import './button.css'; import {state} from './state.js'; export const read = () => state.count"
    );
    const counter =
      "import {state} from './state.js'; export const increment = () => ++state.count";
    await writeFile(join(root, 'counter.js'), counter);
    await writeFile(
      join(staticDir, 'iframe.html'),
      original.replace('"ui":', '"ui/counter":"./installed-counter.js","ui":')
    );
    await writeFile(
      join(staticDir, 'manifests/federation.json'),
      JSON.stringify({
        version: 1,
        shared: {},
        dependencies: {
          ui: { version: '1.0.0', imports: ['read'] },
          'ui/counter': { version: '1.0.0', imports: ['increment'] },
        },
      })
    );
    const watchProvider = vi.fn(watchFederationProvider);
    preview = await startStaticPreview({
      ...options(),
      watchProvider,
      overrides: { 'ui/counter': { root }, ui: { root } },
    });
    const { origin, status } = preview;
    await vi.waitFor(() => expect(status().pending).toBe(false), { timeout: 5000 });
    expect(status().blocked).toBeUndefined();
    expect(watchProvider).toHaveBeenCalledTimes(1);
    const html = await (await fetch(origin + '/iframe.html')).text();
    const { imports } = JSON.parse(html.match(/id="storybook-importmap">([^<]+)/)![1]);
    expect(html.match(/overlay\.css/g)).toHaveLength(1);
    const base = new URL('.', origin + imports.ui);
    expect(new URL('.', origin + imports['ui/counter']).href).toBe(base.href);
    // Both entries are reachable under a single build ID.
    expect((await fetch(origin + '/__federation/1/index.js')).status).toBe(404);
    // Materialize the served graph to execute both entries in the same module cache.
    const files = new Set<string>();
    async function download(file: string) {
      if (files.has(file)) return;
      files.add(file);
      const response = await fetch(new URL(file, base));
      expect(response.ok).toBe(true);
      const code = await response.text();
      await writeFile(join(staticDir, file), code);
      for (const [, chunk] of code.matchAll(/["']\.\/([^"']+\.js)["']/g)) await download(chunk);
    }
    const load = async (name: string) => {
      const file = imports[name].split('/').at(-1);
      await download(file);
      return import(/* @vite-ignore */ join(staticDir, file));
    };
    const { read } = await load('ui');
    const { increment } = await load('ui/counter');
    expect(read()).toBe(0);
    increment();
    expect(read()).toBe(1);
    await writeFile(join(root, 'counter.js'), 'export const renamed = 1');
    await vi.waitFor(
      () => expect(status().blocked).toContain('ui/counter is missing required exports: increment'),
      { timeout: 5000 }
    );
    for (const file of files) {
      expect((await fetch(new URL(file, base))).status).toBe(404);
    }
    await writeFile(join(root, 'counter.js'), 'export const broken = ;');
    await vi.waitFor(() => expect(status().errors.every(Boolean)).toBe(true), { timeout: 5000 });
    expect(status().stale).toBe(false);
    expect(status().blocked).toBeTruthy();
    await writeFile(join(root, 'counter.js'), counter);
    await vi.waitFor(() => expect(status().blocked).toBeUndefined(), { timeout: 5000 });
    const restored = await readImports(origin);
    for (const name of ['ui', 'ui/counter']) {
      expect((await fetch(origin + imports[name])).status).toBe(404);
      expect((await fetch(origin + restored[name])).ok).toBe(true);
    }
  });

  it('requires explicit opt-in and serves plain builds without overrides', async () => {
    await expect(startStaticPreview({ ...options(), features: {} })).rejects.toThrow(
      'experimental_federation'
    );
    await rm(join(staticDir, 'manifests/federation.json'));
    preview = await startStaticPreview({ ...options(), overrides: {} });
    expect(await (await fetch(preview.origin + '/iframe.html')).text()).toBe(original);
    expect(preview.status().blocked).toBeUndefined();
  });

  it('rewrites just the designated dependency, keeps an original and serves only allowed files', async () => {
    preview = await startStaticPreview(options());
    const { origin, status } = preview;
    await vi.waitFor(() => expect(status().pending).toBe(false), { timeout: 5000 });
    expect(status().warnings[0]).toContain('previewing 2.0.0');
    const html = await (await fetch(origin + '/iframe.html?id=button')).text();
    expect(html).toContain('"ui":"/__federation/0/index.js"');
    expect(html).toContain('"react":"./react.js"');
    expect(html).toContain('EventSource');
    expect(html).toContain('Consumer requests ui@^1, previewing 2.0.0');
    expect(html).toContain('/__federation/0/overlay.css');
    expect(html.indexOf('overlay.css')).toBeLessThan(html.indexOf('app.css'));
    expect(await (await fetch(origin + '/__federation/0/index.js')).text()).toContain('local');
    expect(await (await fetch(origin + '/__federation/0/overlay.css')).text()).toContain('red');
    const fallback = await (
      await fetch(origin + '/iframe.html?id=button&viewMode=story&original=1')
    ).text();
    expect(fallback).toContain('Original build');
    expect(fallback).toContain('href="?id=button&amp;viewMode=story"');
    expect(fallback).toContain('"ui":"./installed.js"');
    expect(fallback).not.toContain('__federation/');
    expect(fallback).not.toContain('previewing 2.0.0');
    expect(await readFile(join(staticDir, 'iframe.html'), 'utf8')).toBe(original);
    expect(await (await fetch(origin + '/installed.js')).text()).toContain('installed');
    await symlink(join(root, 'package.json'), join(staticDir, 'leak.json'));
    for (const path of [
      '/leak.json',
      '/..%2fpackage.json',
      '/__federation/0/package.json',
      '/%zz',
    ]) {
      expect((await fetch(origin + path)).status).toBe(404);
    }
    expect((await fetch(origin + '/iframe.html', { method: 'POST' })).status).toBe(405);
    expect(
      (await fetch(origin + '/installed.js', { headers: { Origin: 'https://example.org' } })).status
    ).toBe(403);
  });

  it('reports only the displayed build to the workspace toolbar', async () => {
    preview = await startStaticPreview({ ...options(), managerOrigins: ['http://localhost:6006'] });
    const { origin, status } = preview;
    await vi.waitFor(() => expect(status().pending).toBe(false), { timeout: 5000 });
    const live = await (await fetch(origin + '/iframe.html?id=button')).text();
    expect(live).toContain('storybook:federation:connect');
    expect(live).toContain('"installed":"1.0.0","version":"2.0.0"');
    expect(live).toContain('"entry":"index.js"');
    expect(live).not.toContain(root);
    const fallback = await (await fetch(origin + '/iframe.html?id=button&original=1')).text();
    expect(fallback).toContain('"mode":"original"');
    expect(fallback).not.toContain('2.0.0');
    expect(fallback).not.toContain('EventSource');
  });
  it('keeps the last good edit across consumers but isolates incompatible revisions', async () => {
    const secondDir = join(root, 'second');
    await cp(staticDir, secondDir, { recursive: true });
    await writeFile(
      join(secondDir, 'iframe.html'),
      original.replace(',"react-dom":"./dom.js"', '')
    );
    preview = await startStaticPreview(options());
    const second = await startStaticPreview({ ...options(), staticDir: secondDir });
    const first = preview;
    const currentModule = async (origin: string) => fetch(origin + (await readImports(origin)).ui);
    const expectBoth = async (label: string, stale = false) => {
      await vi.waitFor(
        async () => {
          for (const server of [first, second]) {
            expect(server.status().stale).toBe(stale);
            expect(await (await currentModule(server.origin)).text()).toContain(label);
          }
        },
        { timeout: 5000 }
      );
    };
    const edit = (source: string) => writeFile(join(root, 'index.js'), source);
    try {
      await expectBoth('local');
      await edit("export const label='updated'");
      await expectBoth('updated');
      await edit('export const label = ;');
      await expectBoth('updated', true);
      const beforeBlock = await readImports(second.origin);
      await edit("export { createPortal } from 'react-dom'");
      await vi.waitFor(() => expect(second.status().blocked).toContain('react-dom'), {
        timeout: 5000,
      });
      expect((await fetch(second.origin + beforeBlock.ui)).status).toBe(404);
      expect((await fetch(second.origin + '/__federation/0/index.js')).status).toBe(404);
      await vi.waitFor(
        async () => {
          expect(await (await currentModule(first.origin)).text()).toContain('createPortal');
        },
        { timeout: 5000 }
      );
      await edit("export const label='recovered'");
      await expectBoth('recovered');
      expect(second.status().blocked).toBeUndefined();
    } finally {
      await second.close();
    }
  }, 30000);

  it('blocks a removed export on rebuild and recovers when the export returns', async () => {
    await writeFile(
      join(staticDir, 'manifests/federation.json'),
      JSON.stringify({
        version: 1,
        dependencies: { ui: { version: '1.0.0', imports: ['label'] } },
        shared: { react: '19.0.0' },
      })
    );
    const server = await startStaticPreview(options());
    preview = server;
    await vi.waitFor(() => expect(server.status().pending).toBe(false), { timeout: 5000 });
    expect(server.status().blocked).toBeUndefined();
    const file = join(root, 'index.js');
    await writeFile(file, "export const renamed = 'changed'");
    await vi.waitFor(
      () => expect(server.status().blocked).toContain('missing required exports: label'),
      { timeout: 5000 }
    );
    const url = server.origin + '/iframe.html?id=button';
    expect(await (await fetch(url)).text()).toContain('View original');
    expect(await (await fetch(url + '&original=1')).text()).toContain('./installed.js');
    expect((await fetch(server.origin + '/__federation/0/index.js')).status).toBe(404);
    await writeFile(file, "export const label = 'restored'");
    await vi.waitFor(() => expect(server.status().blocked).toBeUndefined(), { timeout: 5000 });
    expect(
      await (await fetch(server.origin + (await readImports(server.origin)).ui)).text()
    ).toContain('restored');
  }, 20000);

  it('blocks incompatible peers while preserving the original story URL', async () => {
    await manifest('18.0.0');
    preview = await startStaticPreview(options());
    const { origin, status } = preview;
    await vi.waitFor(() => expect(status().blocked).toContain('react@^19'), { timeout: 5000 });
    const html = await (await fetch(origin + '/iframe.html?id=button')).text();
    expect(html).toContain('id=button&amp;original=1');
    expect(html).toContain('View original');
    expect((await fetch(origin + '/__federation/0/index.js')).status).toBe(404);
  });

  it('blocks an override when the consumer did not publish the required metadata', async () => {
    await rm(join(staticDir, 'manifests/federation.json'));
    preview = await startStaticPreview(options());
    expect(preview.status().blocked).toContain('manifest');
    expect(await (await fetch(preview.origin + '/iframe.html?original=1')).text()).toContain(
      'No overrides applied'
    );
  });
});
