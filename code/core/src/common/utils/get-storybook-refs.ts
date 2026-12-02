import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import type { Options, Ref } from 'storybook/internal/types';

import * as pkg from 'empathic/package';

import { getProjectRoot } from './paths.ts';
import { readDependencyManifest } from './read-dependency-manifest.ts';

export const getAutoRefs = async (options: Options): Promise<Record<string, Ref>> => {
  const location = pkg.up({ cwd: options.configDir, last: getProjectRoot() });
  if (!location) {
    return {};
  }
  const directory = dirname(location);

  const { dependencies = [], devDependencies = [] } =
    JSON.parse(await readFile(location, { encoding: 'utf8' })) || {};
  const deps = Object.keys({ ...dependencies, ...devDependencies });

  const list = await Promise.all(
    deps.map(async (d) => {
      const manifest = await readDependencyManifest(directory, d);

      if (manifest?.storybook?.url) {
        return { id: manifest.name, ...manifest.storybook, version: manifest.version };
      }
      return undefined;
    })
  );

  return list.filter(Boolean).reduce(
    (acc, cur) => ({
      ...acc,
      [cur.id]: {
        id: cur.id.toLowerCase(),
        url: stripTrailingSlash(cur.url),
        title: cur.title,
        version: cur.version,
      },
    }),
    {}
  );
};

// The manager build waits for this check, so a ref that does not answer in time is left `unknown`
// rather than `server-checked`: the manager then loads it at runtime with credentials, as it does a
// private ref, which a public host without `Access-Control-Allow-Credentials` refuses, and a failed
// `index.json` shows "Loading of ref failed" instead of falling back to auto-inject. Before the
// budget, such a ref held the whole dev server.
const REF_CHECK_TIMEOUT_MS = 3_000;

export const checkRef = async (url: string) => {
  // Also aborted once the answer is known, so the other request does not stay open: an open
  // request would keep the process alive until the timeout.
  const done = new AbortController();
  const signal = AbortSignal.any([done.signal, AbortSignal.timeout(REF_CHECK_TIMEOUT_MS)]);
  try {
    // Both at once. A private Storybook answers 200, but asked for JSON it returns a `loginUrl`;
    // that answer only counts when the plain request is a 200.
    const [{ ok, status }, data] = await Promise.all([
      fetch(`${url}/iframe.html`, { signal }),
      fetch(`${url}/iframe.html`, { headers: { Accept: 'application/json' }, signal }),
    ]);
    if (!ok || status !== 200) {
      return false;
    }
    if (!data.ok) {
      return true;
    }
    // we might receive non-JSON as a response, because the service ignored our request for JSON response type.
    const json = await data.json().catch(() => {
      signal.throwIfAborted();
      return {};
    });
    return !json.loginUrl;
  } catch {
    return false;
  } finally {
    done.abort();
  }
};

const stripTrailingSlash = (url: string) => url.replace(/\/$/, '');

export const toTitle = (input: string) => {
  const result = input
    .replace(/[A-Z]/g, (f) => ` ${f}`)
    .replace(/[-_][A-Z]/gi, (f) => ` ${f.toUpperCase()}`)
    .replace(/-/g, ' ')
    .replace(/_/g, ' ');

  return `${result.substring(0, 1).toUpperCase()}${result.substring(1)}`.trim();
};

export async function getRefs(options: Options) {
  if (options.test) {
    return {};
  }

  const configured = await options.presets.apply<Record<string, Ref>>(
    'refs',
    await getAutoRefs(options)
  );

  // Ref ids must be lowercase: the router lowercases the URL before extracting refId (router/utils.ts).
  const refs: Record<string, Ref> = Object.fromEntries(
    Object.entries(configured)
      .filter(([, value]) => !value.disable)
      .map(([key, value]): [string, Ref] => {
        const id = key.toLowerCase();
        return [
          id,
          {
            ...value,
            id,
            title: value.title || toTitle(value.id || key),
            url: stripTrailingSlash(value.url),
          },
        ];
      })
  );

  // verify the refs are publicly reachable, if they are not we'll fetch stories.json at runtime, otherwise the ref won't work
  await Promise.all(
    Object.entries(refs).map(async ([k, value]) => {
      const ok = await checkRef(value.url);

      refs[k] = { ...value, type: ok ? 'server-checked' : 'unknown' };
    })
  );

  return refs;
}
