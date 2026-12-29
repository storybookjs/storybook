import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, realpath } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { resolve, sep } from 'node:path';

import { federationToolbarScript } from './toolbar.ts';
import { lookup } from 'mrmime';

import {
  ProviderBuilderError,
  validateFederationProvider,
  type ProviderOptions as Options,
  type Provider,
  type Consumer,
  type WatchProvider,
} from './provider.ts';

type Slot = {
  buildId?: string;
  previousBuildId?: string;
  fileName?: string;
  entry?: string;
  provider?: Provider;
  error?: unknown;
  warning?: string;
  blocked?: string;
};
const prefix = '/__federation/';
const mapTag = /<script type="importmap" id="storybook-importmap">([^<]+)<\/script>/g;

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
}

function withNotice(html: string, message: string, action = '') {
  const notice = `<div data-federation-notice role="status" style="position:fixed;bottom:0;left:0;z-index:2147483647;background:#ffe4af;color:#201000;padding:8px;font:14px/1.4 system-ui;overflow-wrap:anywhere">${escapeHtml(message)}${action}</div>`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, (end) => notice + end) : html + notice;
}

function reloadScript(revision: number) {
  return `<script>
  (() => {
    const stream = new EventSource('${prefix}events');
    stream.onmessage = ({data}) => {
      const state = JSON.parse(data);
      if (state.revision !== ${revision}) {
        stream.close();
        location.reload();
      } else if (state.stale) {
        window.dispatchEvent(new CustomEvent('storybook:federation:stale',{detail:state.stalePackages}));
        if (document.querySelector('[data-federation-stale]')) return;
        const notice = document.createElement('div');
        notice.dataset.federationStale = '';
        notice.setAttribute('role','alert');
        notice.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483647;background:#ffe4af;color:#201000;padding:8px';
        notice.textContent = 'Provider build failed. Showing the last successful build.';
        document.body.append(notice);
      }
    };
  })();
  </script>`;
}

/** Serve a materialized consumer on a dedicated loopback origin. Each override is explicit. */
export async function startStaticPreview({
  watchProvider,
  staticDir,
  indexFile = 'index.json',
  managerOrigins = [],
  lazy = false,
  matchManifest = false,
  features,
  overrides,
}: Pick<Options, 'features'> & {
  watchProvider?: WatchProvider;
  staticDir: string;
  indexFile?: 'index.json' | 'stories.json';
  managerOrigins?: string[];
  lazy?: boolean;
  /** Workspace overrides apply only to dependencies advertised by this consumer. */
  matchManifest?: boolean;
  overrides: Record<string, Omit<Options, 'features'>>;
}) {
  assert(
    features?.experimental_federation,
    'Enable features.experimental_federation to serve a static preview'
  );
  const root = await realpath(staticDir);
  async function asset(path: string) {
    const file = resolve(root, path);
    assert(file.startsWith(root + sep) && (await realpath(file)) === file, 'Invalid static asset');
    return readFile(file);
  }
  const original = (await asset('iframe.html')).toString();
  const requested = Object.keys(overrides);
  const manifest: Consumer | undefined = await asset('manifests/federation.json')
    .then((data) => JSON.parse(data.toString()))
    .catch(() => undefined);
  const declared = manifest?.dependencies;
  const valid = declared && typeof declared === 'object' && !Array.isArray(declared);
  const names = matchManifest
    ? requested.filter((name) => valid && Object.hasOwn(declared, name))
    : requested;
  const skipped = requested
    .filter((name) => !names.includes(name))
    .map((name) => ({
      name,
      reason: valid
        ? 'This build does not declare this dependency as replaceable.'
        : 'No usable federation manifest. Dependency usage is unknown.',
    }));
  const slots: Slot[] = names.map(() => ({}));
  // Only build entries used together. Different consumers may opt into different subsets.
  const groups = new Map<string, number[]>();
  names.forEach((name, index) => {
    const owner = name
      .split('/')
      .slice(0, name.startsWith('@') ? 2 : 1)
      .join('/');
    const key = JSON.stringify([resolve(overrides[name].root), owner]);
    const group = groups.get(key) ?? [];
    group.push(index);
    groups.set(key, group);
  });
  for (const group of groups.values()) group.sort((a, b) => names[a].localeCompare(names[b]));
  let imports: Record<string, string>;
  let invalid: string | undefined;
  try {
    assert(valid, 'Missing dependency declarations');
    const maps = [...original.matchAll(mapTag)];
    assert(maps.length === 1, 'Expected one Storybook import map');
    imports = JSON.parse(maps[0][1]).imports;
    for (const name of names)
      assert(Object.hasOwn(imports, name), `Missing import map entry for ${name}`);
  } catch {
    if (names.length)
      invalid =
        'This build lacks a valid federation manifest or import map for the requested packages.';
  }
  const builds = new Map<string, Provider['files']>();
  let revision = 0;
  const clients = new Set<ServerResponse>();
  function status() {
    const blocked = invalid ?? slots.find((s) => s.blocked)?.blocked;
    const stale = slots.some((s) => s.error && s.provider);
    const pending = !blocked && slots.some((s) => !s.provider);
    return {
      revision,
      stale,
      stalePackages: slots.map((s) => !!(s.error && s.provider)),
      blocked,
      pending,
      warnings: slots.flatMap((s) => (s.warning ? [s.warning] : [])),
    };
  }
  const message = () => `data: ${JSON.stringify(status())}\n\n`;
  function notify() {
    for (const client of clients) client.write(message());
  }
  function preview(url: URL) {
    const { blocked, pending, warnings } = status();
    const toolbar = (originalMode: boolean) => {
      if (!managerOrigins.length) return '';
      const script = federationToolbarScript(
        {
          mode: originalMode ? 'original' : 'static',
          skipped,
          blocked: originalMode ? undefined : blocked,
          pending: !originalMode && pending,
          packages: names.map((name, i) => ({
            name,
            installed: manifest?.dependencies?.[name]?.version,
            version: originalMode ? undefined : slots[i].provider?.version,
            entry: originalMode ? undefined : slots[i].entry,
            warning: originalMode ? undefined : slots[i].warning,
            stale: !originalMode && !!(slots[i].error && slots[i].provider),
          })),
        },
        managerOrigins
      );
      return `<style>html[data-federation-toolbar] :is([data-federation-notice],[data-federation-stale]){display:none!important}</style><script>${script}</script>`;
    };
    if (!names.length) {
      const html = managerOrigins.length
        ? original.replace('</body>', () => toolbar(true) + '</body>')
        : original;
      return skipped.length
        ? withNotice(html, 'Overrides not applied. ' + skipped[0].reason)
        : html;
    }
    if (url.searchParams.get('original') === '1') {
      url.searchParams.delete('original');
      return withNotice(
        original.replace('</body>', () => toolbar(true) + '</body>'),
        'Original build · No overrides applied.',
        ` <a href="${escapeHtml(url.search || '?')}">Retry overrides</a>`
      );
    }
    const script = toolbar(false) + reloadScript(revision);
    if (blocked || pending) {
      url.searchParams.set('original', '1');
      return `<!doctype html><body><p>${escapeHtml(blocked ?? 'Building provider…')}</p><a href="${escapeHtml(url.search)}">View original</a>${script}</body>`;
    }
    const mapped = { ...imports };
    let styles = '';
    for (const group of groups.values()) {
      // The same relative chunk must resolve to one browser module URL across all entries.
      const base = prefix + slots[group[0]].buildId + '/';
      for (const i of group) mapped[names[i]] = base + slots[i].fileName;
      if (slots[group[0]].provider?.files.has('overlay.css'))
        styles += `<link rel="stylesheet" href="${base}overlay.css">`;
    }
    const html = original
      .replace(
        mapTag,
        (tag, json) =>
          tag.replace(json, () =>
            JSON.stringify({ ...JSON.parse(json), imports: mapped }).replaceAll('<', '\\u003c')
          ) + styles
      )
      .replace('</body>', () => script + '</body>');
    return warnings.length ? withNotice(html, warnings.join(' · ')) : html;
  }
  let origin: string;
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reject = (code: number) => {
      res.writeHead(code).end();
    };
    if ('http://' + req.headers.host !== origin) return reject(403);
    if (req.method !== 'GET' && req.method !== 'HEAD') return reject(405);
    const managerRead =
      req.headers.origin &&
      managerOrigins.includes(req.headers.origin) &&
      ['/index.json', '/stories.json', '/metadata.json'].includes(req.url?.split('?')[0] ?? '');
    if (managerRead) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin!);
      res.setHeader('Vary', 'Origin');
    } else if (req.headers.origin && req.headers.origin !== origin) return reject(403);
    const site = req.headers['sec-fetch-site'];
    if (
      !managerRead &&
      site &&
      site !== 'same-origin' &&
      site !== 'none' &&
      req.headers['sec-fetch-mode'] !== 'navigate'
    )
      return reject(403);
    try {
      const url = new URL(req.url!, origin);
      if (url.origin !== origin) return reject(403);
      const path = decodeURIComponent(url.pathname);
      if (path === prefix + 'events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        if (req.method === 'HEAD') return res.end();
        clients.add(res);
        res.on('close', () => clients.delete(res));
        res.write(message());
        return;
      }
      let data: string | Uint8Array | undefined;
      if (path === '/iframe.html') {
        if (
          req.method === 'GET' &&
          url.searchParams.get('original') !== '1' &&
          (url.searchParams.has('id') || req.headers['sec-fetch-mode'] === 'navigate')
        ) {
          await activate();
        }
        data = preview(url);
      } else if (path.startsWith(prefix)) {
        const [buildId, ...parts] = path.slice(prefix.length).split('/');
        data = builds.get(buildId)?.get(parts.join('/'));
      } else {
        // Composition also probes for a legacy index and optional metadata.
        if (managerRead && (path === '/stories.json' || path === '/metadata.json')) {
          return res.writeHead(204).end();
        }
        data = await asset(path === '/index.json' ? indexFile : path.slice(1));
      }
      if (data === undefined) return reject(404);
      res.setHeader('Content-Type', lookup(path) ?? 'application/octet-stream');
      res.end(data);
    } catch {
      reject(404);
    }
  });
  const stops = new Map<number, () => Promise<void>>();
  let startup: Promise<void> | undefined;
  function activate() {
    if (invalid || stops.size === groups.size) return;
    // Share in-flight startup. A later navigation can retry groups that never subscribed.
    return (startup ??= startProviders().finally(() => {
      startup = undefined;
    }));
  }
  async function close() {
    if (server.listening) {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    }
    await startup;
    await Promise.all(Array.from(stops.values(), (stop) => stop()));
  }
  function publish(group: number[], provider: Provider) {
    const primary = names[group[0]];
    const { buildId: previousBuildId, previousBuildId: expired } = slots[group[0]];
    if (expired) builds.delete(expired);
    try {
      assert(provider.name === primary, `Expected ${primary}, received ${provider.name}`);
      assert(manifest, 'Missing federation manifest');
      // All entries share one file map. Validate the entire graph before exposing any of it.
      const validated = group.map((i) => {
        const entry =
          i === group[0]
            ? { fileName: 'index.js', exports: provider.exports, entry: provider.entry }
            : provider.additionalEntries?.get(names[i]);
        assert(entry, `Missing provider entry for ${names[i]}`);
        const warning = validateFederationProvider(
          { ...provider, name: names[i], exports: entry.exports },
          manifest
        );
        return { provider, fileName: entry.fileName, entry: entry.entry, warning };
      });
      for (const id of Object.keys(provider.requirements))
        assert(Object.hasOwn(imports, id), `Missing import map entry for ${id}`);
      // An iframe reloading via SSE may still be fetching the previous build's chunks or CSS.
      const buildId = String(revision);
      builds.set(buildId, provider.files);
      group.forEach((i, position) => {
        slots[i] = { ...validated[position], buildId, previousBuildId };
      });
    } catch (error) {
      if (previousBuildId) builds.delete(previousBuildId);
      const blocked = error instanceof Error ? error.message : 'Incompatible provider';
      for (const i of group) slots[i] = { blocked };
    }
    revision++;
    notify();
  }

  async function startProviders() {
    for (const group of groups.values()) {
      if (stops.has(group[0])) continue;
      const [name, ...additionalSpecifiers] = group.map((i) => names[i]);
      const fail = (error: unknown) => {
        const previous = slots[group[0]].blocked;
        for (const i of group) {
          const slot = slots[i];
          slot.error = error;
          if (!slot.provider) {
            slot.blocked =
              error instanceof ProviderBuilderError
                ? error.message
                : `Build failed for ${names[i]}. See the Storybook terminal for details.`;
          }
        }
        // Repeated startup failures must not send other open tabs into a reload loop.
        if (slots[group[0]].blocked !== previous) revision++;
        notify();
      };
      try {
        assert(watchProvider, 'No provider builder is registered');
        const options = { ...overrides[name], features, specifier: name };
        if (additionalSpecifiers.length) {
          options.additionalSpecifiers = additionalSpecifiers;
          options.federation = {
            ...options.federation,
            provides: Object.fromEntries(
              group.flatMap((i) => {
                const id = names[i];
                const config = overrides[id].federation?.provides?.[id];
                return config ? [[id, config]] : [];
              })
            ),
          };
        }
        stops.set(
          group[0],
          await watchProvider(options, (provider) => publish(group, provider), fail)
        );
      } catch (error) {
        fail(error);
      }
    }
  }
  try {
    if (!lazy) await activate();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    origin = 'http://127.0.0.1:' + address.port;
    return { origin, close, status: () => ({ ...status(), errors: slots.map((s) => s.error) }) };
  } catch (error) {
    await close();
    throw error;
  }
}
