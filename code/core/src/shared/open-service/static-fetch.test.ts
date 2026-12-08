import * as v from 'valibot';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import {
  OpenServiceStaticSnapshotInvalidError,
  OpenServiceStaticSnapshotLoadError,
} from '../../manager-errors.ts';
import { createTestChannel, installTestChannel } from '../../channels/test-channel.ts';
import { defineService } from './service-definition.ts';
import { clearRegistry, serviceRegistryApi } from './service-registry.ts';
import { registerService as registerPreviewService } from './preview.ts';
import { createServiceRuntime } from './service-runtime.ts';
import { staticLoadSyncServiceDef } from './sync-test/static-load/definition.ts';
import { createBrowserStaticLoader, type StaticLoaderContext } from './static-fetch.ts';

const staticFetchServiceDef = defineService({
  id: 'internal-fixture/static-fetch',
  description: 'Fixture for browser static snapshot loading.',
  initialState: { entries: {} } as { entries: Record<string, string> },
  queries: {
    entry: {
      description: 'Reads one entry; load normally calls a command.',
      input: v.object({ id: v.string() }),
      output: v.optional(v.string()),
      handler: (input, ctx) => ctx.self.state.entries[input.id],
      load: async (input, ctx) => {
        await ctx.self.commands.populate(input);
      },
      staticPath: (input) => `${input.id}.json`,
    },
  },
  commands: {
    populate: {
      description: 'Populates one entry via a live command.',
      input: v.object({ id: v.string() }),
      output: v.void(),
      handler: async (input, ctx) => {
        ctx.self.setState((state) => {
          state.entries[input.id] = 'live';
        });
      },
    },
  },
});

const staticLoaderContext = {
  serviceId: staticFetchServiceDef.id,
  queryName: 'entry',
  input: { id: 'alpha' },
} satisfies StaticLoaderContext;

describe('createBrowserStaticLoader', () => {
  const originalConfigType = globalThis.CONFIG_TYPE;

  afterEach(() => {
    globalThis.CONFIG_TYPE = originalConfigType;
    vi.restoreAllMocks();
  });

  it('returns undefined in development', () => {
    globalThis.CONFIG_TYPE = 'DEVELOPMENT';

    expect(createBrowserStaticLoader()).toBeUndefined();
  });

  it('fetches snapshots from ./services/<logicalPath> in production', async () => {
    globalThis.CONFIG_TYPE = 'PRODUCTION';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ entries: { alpha: 'from-file' } }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const loader = createBrowserStaticLoader();
    const snapshot = await loader!('internal-fixture/static-fetch/alpha.json', staticLoaderContext);

    expect(fetchMock).toHaveBeenCalledWith('./services/internal-fixture/static-fetch/alpha.json');
    expect(snapshot).toEqual({ entries: { alpha: 'from-file' } });
  });

  it('shares one request between loads of a snapshot that start together', async () => {
    globalThis.CONFIG_TYPE = 'PRODUCTION';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ entries: { alpha: 'from-file' } }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const loader = createBrowserStaticLoader()!;
    const path = 'internal-fixture/static-fetch/alpha.json';

    const together = await Promise.all([
      loader(path, staticLoaderContext),
      loader(path, staticLoaderContext),
      loader('internal-fixture/static-fetch/beta.json', staticLoaderContext),
    ]);
    expect(together[0]).toEqual({ entries: { alpha: 'from-file' } });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // A load that starts after the answer asks again: the file may be another by then.
    await loader(path, staticLoaderContext);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  // A Storybook deployed below the origin root - a GitHub Pages project site, a docs site mounted
  // under a path - must still reach its own snapshots, and the manager and the preview iframe must
  // agree on where those are. An origin-absolute request would leave the deployment entirely.
  it('resolves under the deployment directory from both the manager and the preview iframe', async () => {
    globalThis.CONFIG_TYPE = 'PRODUCTION';
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchMock);

    await createBrowserStaticLoader()!('core/story-docs/button.json', staticLoaderContext);
    const [requested] = fetchMock.mock.calls[0] as unknown as [string];

    const managerDocument = 'https://acme.github.io/design-system/';
    const previewDocument = 'https://acme.github.io/design-system/iframe.html?id=button--primary';
    const expected = 'https://acme.github.io/design-system/services/core/story-docs/button.json';

    expect(new URL(requested, managerDocument).href).toBe(expected);
    expect(new URL(requested, previewDocument).href).toBe(expected);
  });

  it('rejects when the response is not ok', async () => {
    globalThis.CONFIG_TYPE = 'PRODUCTION';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 404, statusText: 'Not Found' }))
    );

    const loader = createBrowserStaticLoader();

    const error = await loader!('missing.json', staticLoaderContext).catch(
      (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(OpenServiceStaticSnapshotLoadError);
    expect(error).toMatchObject({
      data: {
        serviceId: staticFetchServiceDef.id,
        queryName: 'entry',
        input: { id: 'alpha' },
        logicalPath: 'missing.json',
        url: './services/missing.json',
        cause: { status: 404, statusText: 'Not Found' },
        status: 404,
        statusText: 'Not Found',
      },
    });
  });

  it('rejects when fetch fails', async () => {
    globalThis.CONFIG_TYPE = 'PRODUCTION';
    const cause = new Error('network down');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw cause;
      })
    );

    const loader = createBrowserStaticLoader();

    await expect(loader!('network.json', staticLoaderContext)).rejects.toMatchObject({
      data: {
        serviceId: staticFetchServiceDef.id,
        queryName: 'entry',
        input: { id: 'alpha' },
        logicalPath: 'network.json',
        url: './services/network.json',
        cause,
      },
    });
  });

  it('rejects when JSON parsing fails', async () => {
    globalThis.CONFIG_TYPE = 'PRODUCTION';
    const cause = new SyntaxError('bad json');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => {
          throw cause;
        },
      }))
    );

    const loader = createBrowserStaticLoader();

    await expect(loader!('broken.json', staticLoaderContext)).rejects.toMatchObject({
      data: {
        serviceId: staticFetchServiceDef.id,
        queryName: 'entry',
        input: { id: 'alpha' },
        logicalPath: 'broken.json',
        url: './services/broken.json',
        cause,
      },
    });
  });

  it('rejects when the snapshot is not a plain object', async () => {
    globalThis.CONFIG_TYPE = 'PRODUCTION';
    const received = ['not an object'];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => received,
      }))
    );

    const loader = createBrowserStaticLoader();

    const error = await loader!('invalid.json', staticLoaderContext).catch(
      (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(OpenServiceStaticSnapshotInvalidError);
    expect(error).toMatchObject({
      data: {
        serviceId: staticFetchServiceDef.id,
        queryName: 'entry',
        input: { id: 'alpha' },
        logicalPath: 'invalid.json',
        url: './services/invalid.json',
        received,
      },
    });
  });
});

describe('static loader in service runtime', () => {
  it('applies fetched snapshots instead of running the authored load command', async () => {
    const staticLoader = vi.fn(async (logicalPath: string) => {
      if (logicalPath === 'internal-fixture/static-fetch/alpha.json') {
        return { entries: { alpha: 'static-alpha' } };
      }
      if (logicalPath === 'internal-fixture/static-fetch/beta.json') {
        return { entries: { beta: 'static-beta' } };
      }
      throw new Error(`Unexpected static path: ${logicalPath}`);
    });

    const runtime = createServiceRuntime(
      staticFetchServiceDef,
      { registryApi: serviceRegistryApi, staticLoader },
      structuredClone(staticFetchServiceDef.initialState)
    );

    await runtime.queries.entry.loaded({ id: 'alpha' });
    await runtime.queries.entry.loaded({ id: 'beta' });

    expect(runtime.queries.entry.get({ id: 'alpha' })).toBe('static-alpha');
    expect(runtime.queries.entry.get({ id: 'beta' })).toBe('static-beta');
    expect(staticLoader).toHaveBeenCalledWith('internal-fixture/static-fetch/alpha.json', {
      serviceId: staticFetchServiceDef.id,
      queryName: 'entry',
      input: { id: 'alpha' },
    });
    expect(staticLoader).toHaveBeenCalledWith('internal-fixture/static-fetch/beta.json', {
      serviceId: staticFetchServiceDef.id,
      queryName: 'entry',
      input: { id: 'beta' },
    });
  });

  it('resolves static-load demo entries through the preview registerService path', async () => {
    const originalConfigType = globalThis.CONFIG_TYPE;
    globalThis.CONFIG_TYPE = 'PRODUCTION';

    const channel = createTestChannel();
    installTestChannel(channel);
    clearRegistry();
    onTestFinished(() => {
      globalThis.CONFIG_TYPE = originalConfigType;
      clearRegistry();
      installTestChannel(null);
      vi.restoreAllMocks();
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('alpha.json')) {
          return {
            ok: true,
            json: async () => ({ entries: { alpha: 'static-load:alpha' } }),
          };
        }

        if (url.endsWith('beta.json')) {
          return {
            ok: true,
            json: async () => ({ entries: { beta: 'static-load:beta' } }),
          };
        }

        return { ok: false };
      })
    );

    const service = registerPreviewService(staticLoadSyncServiceDef);

    await expect(service.queries.entry.loaded({ id: 'alpha' })).resolves.toBe('static-load:alpha');
  });

  it('runs the authored load when no static loader is configured', async () => {
    const runtime = createServiceRuntime(
      staticFetchServiceDef,
      { registryApi: serviceRegistryApi },
      structuredClone(staticFetchServiceDef.initialState)
    );

    await runtime.queries.entry.loaded({ id: 'alpha' });

    expect(runtime.queries.entry.get({ id: 'alpha' })).toBe('live');
  });
});
