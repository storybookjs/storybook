import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchManifests as getManifests,
  parseManifestRef,
  resolveComponentEntry,
  resolveComponentStories,
  resolveDocEntry as resolveDoc,
  sourceUrlManifestProvider,
} from './access-provider.ts';
import { createCompositionDocsSources, listSources } from './multi-source.ts';
import { ManifestGetError, RequiresOwnMcpError, type Source } from './sources.ts';
import type {
  ComponentManifest,
  ComponentManifestMap,
  ComponentManifestV1,
  Doc,
  DocsManifestMap,
  DocV1,
} from './manifest-formatter/manifest-types.ts';

/**
 * Composition listing, expressed the way the tools now reach it: one access per source, each
 * failing independently. Mirrors the shape the previous `getMultiSourceManifests` returned.
 */
async function getMultiSourceManifests(
  sources: Source[],
  request?: Request,
  manifestProvider?: Parameters<typeof createCompositionDocsSources>[0]['manifestProvider']
) {
  const listings = await listSources(
    createCompositionDocsSources({ sources, manifestProvider, getRequest: () => request }),
    { withStoryIds: false }
  );
  return listings.map(({ source, manifests, error, notice }) => ({
    source,
    componentManifest: manifests?.componentManifest ?? { v: 1 as const, components: {} },
    docsManifest: manifests?.docsManifest,
    ...(error ? { error } : {}),
    ...(notice ? { notice } : {}),
  }));
}

/**
 * Helper function to create a mock Request object
 */
function createMockRequest(url: string): Request {
  return new Request(url, {
    method: 'POST',
  });
}

/**
 * Helper to create a successful JSON fetch response
 */
function createJsonResponse(data: unknown) {
  return {
    ok: true,
    headers: {
      get: vi.fn().mockReturnValue('application/json'),
    },
    text: vi.fn().mockResolvedValue(JSON.stringify(data)),
  };
}

/**
 * Helper to create a 404 response
 */
function create404Response() {
  return {
    ok: false,
    status: 404,
    statusText: 'Not Found',
  };
}

/**
 * Helper to create a fetch mock that returns different responses based on URL
 */
function createFetchMock(responses: { components?: unknown; docs?: unknown }) {
  return vi.fn().mockImplementation((url: string) => {
    if (url.includes('components.json')) {
      if (responses.components instanceof Error) {
        return Promise.reject(responses.components);
      }
      return Promise.resolve(
        responses.components !== undefined
          ? createJsonResponse(responses.components)
          : create404Response()
      );
    }
    if (url.includes('docs.json')) {
      if (responses.docs instanceof Error) {
        return Promise.reject(responses.docs);
      }
      return Promise.resolve(
        responses.docs !== undefined ? createJsonResponse(responses.docs) : create404Response()
      );
    }
    return Promise.resolve(create404Response());
  });
}

/**
 * Helper to create a manifestProvider mock that returns different responses based on path
 */
function createManifestProviderMock(responses: {
  components?: string | Error;
  docs?: string | Error;
}) {
  return vi.fn().mockImplementation((_request: Request | undefined, path: string) => {
    if (path.includes('components.json')) {
      if (responses.components instanceof Error) {
        return Promise.reject(responses.components);
      }
      return responses.components !== undefined
        ? Promise.resolve(responses.components)
        : Promise.reject(new Error('Components not found'));
    }
    if (path.includes('docs.json')) {
      if (responses.docs instanceof Error) {
        return Promise.reject(responses.docs);
      }
      return responses.docs !== undefined
        ? Promise.resolve(responses.docs)
        : Promise.reject(new Error('Docs not found'));
    }
    return Promise.reject(new Error('Unknown path'));
  });
}

describe('getManifest', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  describe('error cases', () => {
    it('should throw ManifestGetError when request is not provided and using default provider', async () => {
      await expect(getManifests()).rejects.toThrow(ManifestGetError);
      await expect(getManifests()).rejects.toThrow(
        "You must either pass the original request forward to the server context, or set a custom manifestProvider that doesn't need the request"
      );
    });
    it('should throw ManifestGetError when request is undefined and using default provider', async () => {
      await expect(getManifests(undefined)).rejects.toThrow(ManifestGetError);
      await expect(getManifests(undefined)).rejects.toThrow(
        "You must either pass the original request forward to the server context, or set a custom manifestProvider that doesn't need the request"
      );
    });
    it('should throw ManifestGetError when fetch fails with 404 and include hint about componentsManifest', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 404,
          statusText: 'Not Found',
        })
      );

      const request = createMockRequest('https://example.com/mcp');
      await expect(getManifests(request)).rejects.toThrow(ManifestGetError);
      await expect(getManifests(request)).rejects.toThrow(
        'Failed to fetch manifest: 404 Not Found'
      );
      await expect(getManifests(request)).rejects.toThrow('componentsManifest');
      await expect(getManifests(request)).rejects.toThrow('experimentalComponentsManifest');
    });

    it('should throw ManifestGetError when fetch fails with 500 without manifest hint', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
        })
      );

      const request = createMockRequest('https://example.com/mcp');
      await expect(getManifests(request)).rejects.toThrow(
        'Failed to fetch manifest: 500 Internal Server Error'
      );
      try {
        await getManifests(request);
      } catch (error) {
        expect((error as Error).message).not.toContain('componentsManifest');
      }
    });

    it('should throw ManifestGetError when content type is not JSON', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          headers: {
            get: vi.fn().mockReturnValue('text/html'),
          },
        })
      );

      const request = createMockRequest('https://example.com/mcp');
      await expect(getManifests(request)).rejects.toThrow(ManifestGetError);
      await expect(getManifests(request)).rejects.toThrow(
        'Invalid content type: expected application/json, got text/html'
      );
    });

    it('should throw ManifestGetError when response is not valid JSON', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url.includes('components.json')) {
            return Promise.resolve({
              ok: true,
              headers: {
                get: vi.fn().mockReturnValue('application/json'),
              },
              text: vi.fn().mockResolvedValue('not valid json{'),
            });
          }
          return Promise.resolve(create404Response());
        })
      );

      const request = createMockRequest('https://example.com/mcp');
      await expect(getManifests(request)).rejects.toThrow(ManifestGetError);
      await expect(getManifests(request)).rejects.toThrow('Failed to parse component manifest:');
    });

    it('should throw ManifestGetError when manifest schema is invalid', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          headers: {
            get: vi.fn().mockReturnValue('application/json'),
          },
          text: vi.fn().mockResolvedValue(
            JSON.stringify({
              // Missing required 'components' field
              v: 1,
            })
          ),
        })
      );

      const request = createMockRequest('https://example.com/mcp');
      await expect(getManifests(request)).rejects
        .toThrowErrorMatchingInlineSnapshot(`[ManifestGetError: Failed to parse component manifest:
Invalid key: Expected "components" but received undefined]`);
    });

    it('should throw ManifestGetError when components object is empty', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          headers: {
            get: vi.fn().mockReturnValue('application/json'),
          },
          text: vi.fn().mockResolvedValue(
            JSON.stringify({
              v: 1,
              components: {},
            })
          ),
        })
      );

      const request = createMockRequest('https://example.com/mcp');
      await expect(getManifests(request)).rejects.toThrow(ManifestGetError);
      await expect(getManifests(request)).rejects.toThrow('No components found in the manifest');
    });

    it('should wrap network errors in ManifestGetError', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network connection failed')));

      const request = createMockRequest('https://example.com/mcp');
      await expect(getManifests(request)).rejects.toThrow(ManifestGetError);
      await expect(getManifests(request)).rejects.toThrow('Network connection failed');
    });

    it('should preserve ManifestGetError when already thrown', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 404,
          statusText: 'Not Found',
        })
      );

      const request = createMockRequest('https://example.com/mcp');
      try {
        await getManifests(request);
      } catch (error) {
        expect(error).toBeInstanceOf(ManifestGetError);
        expect((error as ManifestGetError).url).toBe(
          'https://example.com/manifests/components.json'
        );
      }
    });
  });

  describe('success cases', () => {
    it('should successfully fetch and parse a valid manifest', async () => {
      const validManifest: ComponentManifestMap = {
        v: 0,
        components: {
          button: {
            id: 'button',
            path: 'src/components/Button.tsx',
            name: 'Button',
            description: 'A button component',
          },
        },
      };

      vi.stubGlobal('fetch', createFetchMock({ components: validManifest }));

      const request = createMockRequest('https://example.com/mcp');
      const result = await getManifests(request);

      expect(result).toEqual({ componentManifest: validManifest });
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(global.fetch).toHaveBeenCalledWith('https://example.com/manifests/components.json');
      expect(global.fetch).toHaveBeenCalledWith('https://example.com/manifests/docs.json');
    });

    it('should keep the title of a shallow docs row', async () => {
      const docsManifest = {
        v: 1,
        docs: {
          'guides-spacing--docs': {
            id: 'guides-spacing--docs',
            name: 'Docs',
            title: 'Guides/Spacing',
            mdx: { $ref: '../services/addon-docs/mdx/guides-spacing--docs.json#/components/x' },
          },
        },
      };
      vi.stubGlobal(
        'fetch',
        createFetchMock({
          components: { v: 1, components: { button: { id: 'button', name: 'Button' } } },
          docs: docsManifest,
        })
      );

      const result = await getManifests(createMockRequest('https://example.com/mcp'));

      expect(result.docsManifest).toEqual(docsManifest);
    });

    it.each([
      ['https://example.com/mcp', 'https://example.com'],
      ['https://example.com/mcp/', 'https://example.com'],
      ['https://example.com/tools/mcp?transport=sse', 'https://example.com'],
      ['https://example.com/storybook/tools/mcp', 'https://example.com'],
      ['http://localhost:6006/custom-mcp', 'http://localhost:6006'],
    ])('should derive manifest URLs from the request origin for %s', async (requestUrl, origin) => {
      const validManifest: ComponentManifestMap = {
        v: 0,
        components: {
          button: {
            id: 'button',
            path: 'src/components/Button.tsx',
            name: 'Button',
            description: 'A button component',
          },
        },
      };

      vi.stubGlobal('fetch', createFetchMock({ components: validManifest }));

      const request = createMockRequest(requestUrl);
      const result = await getManifests(request);

      expect(result).toEqual({ componentManifest: validManifest });
      expect(global.fetch).toHaveBeenCalledWith(`${origin}/manifests/components.json`);
      expect(global.fetch).toHaveBeenCalledWith(`${origin}/manifests/docs.json`);
    });

    it('should successfully fetch and parse both component and docs manifests', async () => {
      const validComponentManifest: ComponentManifestMap = {
        v: 0,
        components: {
          button: {
            id: 'button',
            path: 'src/components/Button.tsx',
            name: 'Button',
            description: 'A button component',
          },
        },
      };

      const validDocsManifest: DocsManifestMap = {
        v: 0,
        docs: {
          'getting-started': {
            id: 'getting-started',
            name: 'Getting Started',
            title: 'Getting Started Guide',
            path: 'docs/getting-started.mdx',
            content: '# Getting Started\n\nWelcome to our component library.',
          },
        },
      };

      vi.stubGlobal(
        'fetch',
        createFetchMock({
          components: validComponentManifest,
          docs: validDocsManifest,
        })
      );

      const request = createMockRequest('https://example.com/mcp');
      const result = await getManifests(request);

      expect(result).toEqual({
        componentManifest: validComponentManifest,
        docsManifest: validDocsManifest,
      });
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('manifestProvider', () => {
    it('should use manifestProvider when provided', async () => {
      const validManifest: ComponentManifestMap = {
        v: 0,
        components: {
          button: {
            id: 'button',
            path: 'src/components/Button.tsx',
            name: 'Button',
            description: 'A button component',
          },
        },
      };

      const request = createMockRequest('https://example.com/mcp');
      const manifestProvider = createManifestProviderMock({
        components: JSON.stringify(validManifest),
      });

      const result = await getManifests(request, manifestProvider);

      expect(result).toEqual({ componentManifest: validManifest });
      expect(manifestProvider).toHaveBeenCalledTimes(2);
      expect(manifestProvider).toHaveBeenCalledWith(
        request,
        './manifests/components.json',
        undefined
      );
      expect(manifestProvider).toHaveBeenCalledWith(request, './manifests/docs.json', undefined);
      // fetch should not be called when manifestProvider is used
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('should allow manifestProvider to work without request', async () => {
      const validManifest: ComponentManifestMap = {
        v: 0,
        components: {
          button: {
            id: 'button',
            path: 'src/components/Button.tsx',
            name: 'Button',
            description: 'A button component',
          },
        },
      };

      const manifestProvider = createManifestProviderMock({
        components: JSON.stringify(validManifest),
      });

      const result = await getManifests(undefined, manifestProvider);

      expect(result).toEqual({ componentManifest: validManifest });
      expect(manifestProvider).toHaveBeenCalledTimes(2);
      expect(manifestProvider).toHaveBeenCalledWith(
        undefined,
        './manifests/components.json',
        undefined
      );
      // fetch should not be called when manifestProvider is used
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('should fallback to fetch when manifestProvider is not provided', async () => {
      const validManifest: ComponentManifestMap = {
        v: 0,
        components: {
          button: {
            id: 'button',
            path: 'src/components/Button.tsx',
            name: 'Button',
            description: 'A button component',
          },
        },
      };

      vi.stubGlobal('fetch', createFetchMock({ components: validManifest }));

      const request = createMockRequest('https://example.com/mcp');
      const result = await getManifests(request);

      expect(result).toEqual({ componentManifest: validManifest });
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(global.fetch).toHaveBeenCalledWith('https://example.com/manifests/components.json');
    });

    it('should handle errors from manifestProvider', async () => {
      const request = createMockRequest('https://example.com/mcp');
      const manifestProvider = createManifestProviderMock({
        components: new Error('File not found'),
      });

      await expect(getManifests(request, manifestProvider)).rejects.toThrow(ManifestGetError);
      await expect(getManifests(request, manifestProvider)).rejects.toThrow(
        'Failed to get component manifest: File not found'
      );
    });

    it('should handle invalid JSON from manifestProvider', async () => {
      const request = createMockRequest('https://example.com/mcp');
      const manifestProvider = createManifestProviderMock({
        components: 'not valid json{',
      });

      await expect(getManifests(request, manifestProvider)).rejects.toThrow(ManifestGetError);
    });
  });

  describe('getMultiSourceManifests', () => {
    const localSource: Source = { id: 'local', title: 'Local' };
    const remoteSource: Source & { url: string } = {
      id: 'remote',
      title: 'Remote',
      url: 'http://remote.example.com',
    };

    const localManifest: ComponentManifestMap = {
      v: 0,
      components: {
        button: {
          id: 'button',
          path: 'src/Button.tsx',
          name: 'Button',
        },
      },
    };

    const remoteManifest: ComponentManifestMap = {
      v: 0,
      components: {
        badge: {
          id: 'badge',
          path: 'src/Badge.tsx',
          name: 'Badge',
        },
      },
    };

    it('should fetch manifests from multiple sources in parallel', async () => {
      const manifestProvider = vi
        .fn()
        .mockImplementation((_req: Request | undefined, path: string, source?: Source) => {
          if (path.includes('docs.json')) {
            return Promise.reject(new Error('Not found'));
          }
          const manifest = source?.id === 'remote' ? remoteManifest : localManifest;
          return Promise.resolve(JSON.stringify(manifest));
        });

      const results = await getMultiSourceManifests(
        [localSource, remoteSource],
        undefined,
        manifestProvider
      );

      expect(results).toHaveLength(2);
      expect(results[0]!.source.id).toBe('local');
      expect(results[0]!.componentManifest).toEqual(localManifest);
      expect(results[0]!.error).toBeUndefined();
      expect(results[1]!.source.id).toBe('remote');
      expect(results[1]!.componentManifest).toEqual(remoteManifest);
      expect(results[1]!.error).toBeUndefined();
    });

    it('should capture errors for individual sources without failing', async () => {
      const manifestProvider = vi
        .fn()
        .mockImplementation((_req: Request | undefined, path: string, source?: Source) => {
          if (source?.id === 'remote') {
            return Promise.reject(new Error('401 Unauthorized'));
          }
          if (path.includes('docs.json')) {
            return Promise.reject(new Error('Not found'));
          }
          return Promise.resolve(JSON.stringify(localManifest));
        });

      const results = await getMultiSourceManifests(
        [localSource, remoteSource],
        undefined,
        manifestProvider
      );

      expect(results).toHaveLength(2);
      expect(results[0]!.error).toBeUndefined();
      expect(results[0]!.componentManifest).toEqual(localManifest);
      expect(results[1]!.error).toContain('401 Unauthorized');
      expect(results[1]!.componentManifest).toEqual({ v: 1, components: {} });
    });

    it('should capture requires-own-mcp notices without treating them as failed output', async () => {
      const manifestProvider = vi
        .fn()
        .mockImplementation((_req: Request | undefined, path: string, source?: Source) => {
          if (source?.id === 'remote') {
            return Promise.reject(new RequiresOwnMcpError(remoteSource));
          }
          if (path.includes('docs.json')) {
            return Promise.reject(new Error('Not found'));
          }
          return Promise.resolve(JSON.stringify(localManifest));
        });

      const results = await getMultiSourceManifests(
        [localSource, remoteSource],
        undefined,
        manifestProvider
      );

      expect(results).toHaveLength(2);
      expect(results[0]!.error).toBeUndefined();
      expect(results[1]!.error).toBeUndefined();
      expect(results[1]!.notice).toEqual({
        kind: 'requires-own-mcp',
        endpoint: 'http://remote.example.com/mcp',
      });
    });

    it('should throw when all sources fail', async () => {
      const manifestProvider = vi.fn().mockRejectedValue(new Error('Failed'));

      await expect(
        getMultiSourceManifests([localSource, remoteSource], undefined, manifestProvider)
      ).rejects.toThrow('Failed to fetch manifests from any source');
    });

    it('should pass source to manifestProvider', async () => {
      const manifestProvider = vi
        .fn()
        .mockImplementation((_req: Request | undefined, path: string, _source?: Source) => {
          if (path.includes('docs.json')) {
            return Promise.reject(new Error('Not found'));
          }
          return Promise.resolve(JSON.stringify(localManifest));
        });

      await getMultiSourceManifests([localSource, remoteSource], undefined, manifestProvider);

      // Each source calls provider twice (components + docs)
      expect(manifestProvider).toHaveBeenCalledWith(
        undefined,
        './manifests/components.json',
        localSource
      );
      expect(manifestProvider).toHaveBeenCalledWith(
        undefined,
        './manifests/components.json',
        remoteSource
      );
    });
  });
});

describe('parseManifestRef', () => {
  it('resolves a `../`-prefixed ref relative to the component manifest location', () => {
    expect(parseManifestRef('../services/core/docgen/button.json#/components/button')).toEqual({
      path: './services/core/docgen/button.json',
      pointer: ['components', 'button'],
    });
  });

  it('resolves a sibling ref within the manifests directory', () => {
    expect(parseManifestRef('./button.json#/components/button')).toEqual({
      path: './manifests/button.json',
      pointer: ['components', 'button'],
    });
  });

  it('decodes JSON-pointer escape sequences', () => {
    expect(parseManifestRef('../x.json#/a~1b/c~0d')).toEqual({
      path: './x.json',
      pointer: ['a/b', 'c~d'],
    });
  });
});

describe('sourceUrlManifestProvider', () => {
  const source: Source = { id: 'ds', title: 'DS', url: 'https://ds.example.com/sub/' };

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { headers: { 'content-type': 'application/json' } }))
    );
  });

  it('loads a large manifest that takes several seconds to arrive', async () => {
    vi.useFakeTimers();
    // Node's `AbortSignal.timeout` ignores fake timers, so swap in one that follows them.
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('timed out', 'TimeoutError')), ms);
      return controller.signal;
    });
    vi.mocked(fetch).mockImplementation(
      (_url, init) =>
        new Promise((resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
          setTimeout(
            () => resolve(new Response('{}', { headers: { 'content-type': 'application/json' } })),
            8_000
          );
        })
    );

    try {
      const result = sourceUrlManifestProvider(undefined, './manifests/components.json', source);
      await vi.advanceTimersByTimeAsync(8_000);
      await expect(result).resolves.toBe('{}');
    } finally {
      vi.useRealTimers();
    }
  });

  it('fetches under the source url, keeping its sub-path', async () => {
    await sourceUrlManifestProvider(undefined, './manifests/components.json', source);

    expect(fetch).toHaveBeenCalledWith('https://ds.example.com/sub/manifests/components.json', {
      signal: expect.any(AbortSignal),
    });
  });

  it('keeps a $ref with a scheme-like segment under the source url', async () => {
    const { path } = parseManifestRef('../http:169.254.169.254/latest/x.json#/');

    await sourceUrlManifestProvider(undefined, path, source);

    expect(fetch).toHaveBeenCalledWith(
      'https://ds.example.com/sub/http:169.254.169.254/latest/x.json',
      { signal: expect.any(AbortSignal) }
    );
  });

  it('reads a 401 without an OAuth challenge as a failed fetch, not as a private Storybook with an MCP server', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response('', { status: 401, headers: { 'www-authenticate': 'Basic realm="preview"' } })
    );

    await expect(
      sourceUrlManifestProvider(undefined, './manifests/components.json', source)
    ).rejects.toBeInstanceOf(ManifestGetError);
  });

  it('lists a source that answers 401 with an OAuth challenge as a notice pointing at its own MCP endpoint', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response('{}', {
        status: 401,
        headers: {
          'www-authenticate':
            'Bearer resource_metadata="https://ds.example.com/.well-known/oauth-protected-resource"',
        },
      })
    );

    const [listing] = await listSources(
      createCompositionDocsSources({
        sources: [source],
        manifestProvider: sourceUrlManifestProvider,
      }),
      { withStoryIds: false }
    );

    expect(listing).toEqual({
      source,
      notice: { kind: 'requires-own-mcp', endpoint: 'https://ds.example.com/sub/mcp' },
    });
  });
});

describe('resolveComponentEntry', () => {
  const stub: ComponentManifestV1 = {
    id: 'button',
    name: 'Button',
    description: 'A button',
    docgen: { $ref: '../services/core/docgen/button.json#/components/button' },
  };

  it('returns the component unchanged when it has no docgen $ref', async () => {
    const plain: ComponentManifest = { id: 'button', name: 'Button', path: 'src/Button.tsx' };
    const provider = vi.fn();
    await expect(resolveComponentEntry(plain, undefined, provider)).resolves.toBe(plain);
    expect(provider).not.toHaveBeenCalled();
  });

  it('fetches the referenced file and merges the resolved entry over the stub', async () => {
    const provider = vi.fn().mockResolvedValue(
      JSON.stringify({
        components: {
          button: {
            id: 'button',
            name: 'Button',
            path: 'src/Button.tsx',
            stories: [{ name: 'Primary', snippet: '<Button />' }],
          },
        },
      })
    );

    const resolved = await resolveComponentEntry(stub, undefined, provider);

    // Provider is asked for the resolved (relative) path of the referenced file.
    expect(provider).toHaveBeenCalledWith(
      undefined,
      './services/core/docgen/button.json',
      undefined
    );
    expect(resolved.path).toBe('src/Button.tsx');
    expect(resolved.stories).toEqual([{ name: 'Primary', snippet: '<Button />' }]);
    // Stub identity fields are retained.
    expect(resolved.id).toBe('button');
  });

  it('throws when the JSON pointer does not resolve', async () => {
    const provider = vi.fn().mockResolvedValue(JSON.stringify({ components: {} }));
    await expect(resolveComponentEntry(stub, undefined, provider)).rejects.toThrow(
      ManifestGetError
    );
  });
});

describe('resolveComponentEntry (split/ref format)', () => {
  // Provider that serves the per-component service files referenced from the index.
  const provider = vi.fn(async (_req: Request | undefined, path: string) => {
    switch (path) {
      case './services/core/docgen/button.json':
        return JSON.stringify({
          components: {
            button: {
              id: 'button',
              name: 'Button',
              path: 'src/Button.tsx',
              jsDocTags: {},
              reactComponentMeta: {
                props: { label: { type: { name: 'string' }, required: true } },
              },
              // argTypes must be dropped by the adapter.
              argTypes: { label: { control: 'text' } },
            },
          },
        });
      case './services/core/story-docs/button.json':
        return JSON.stringify({
          components: {
            button: {
              id: 'button',
              name: 'Button',
              path: 'src/Button.tsx',
              import: "import { Button } from './Button'",
              stories: {
                'button--primary': {
                  id: 'button--primary',
                  name: 'Primary',
                  snippet: '<Button />',
                },
              },
            },
          },
        });
      case './services/addon-docs/mdx/button.json':
        return JSON.stringify({
          components: {
            button: {
              id: 'button',
              name: 'Button',
              docs: {
                'button--docs': {
                  id: 'button--docs',
                  name: 'Docs',
                  title: 'Button',
                  content: '# Button',
                },
              },
            },
          },
        });
      default:
        throw new ManifestGetError(`unexpected path ${path}`);
    }
  });

  beforeEach(() => {
    provider.mockClear();
  });

  const indexEntry: ComponentManifestV1 = {
    id: 'button',
    name: 'Button',
    summary: 'A button',
    docgen: { $ref: '../services/core/docgen/button.json#/components/button' },
    stories: { $ref: '../services/core/story-docs/button.json#/components/button' },
    docs: {
      'button--docs': {
        id: 'button--docs',
        name: 'Docs',
        mdx: {
          $ref: '../services/addon-docs/mdx/button.json#/components/button/docs/button--docs',
        },
      },
    },
  };

  it('follows docgen, story-docs and mdx refs and adapts to the internal shape', async () => {
    const resolved = await resolveComponentEntry(indexEntry, undefined, provider);

    // docgen: reactComponentMeta passed through, argTypes dropped.
    expect(resolved.reactComponentMeta).toEqual({
      props: { label: { type: { name: 'string' }, required: true } },
    });
    expect('argTypes' in resolved).toBe(false);
    expect(resolved.path).toBe('src/Button.tsx');
    // story-docs record -> Story[]
    expect(resolved.stories).toEqual([
      { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
    ]);
    expect(resolved.import).toBe("import { Button } from './Button'");
    // mdx ref row -> resolved Doc
    expect(resolved.docs?.['button--docs']).toEqual({
      id: 'button--docs',
      name: 'Docs',
      title: 'Button',
      content: '# Button',
    });
    // identity from the index entry is authoritative
    expect(resolved.id).toBe('button');
  });

  it('returns inline (v0) entries unchanged without calling the provider', async () => {
    const inline: ComponentManifest = {
      id: 'button',
      name: 'Button',
      stories: [{ name: 'Primary', snippet: '<Button />' }],
    };
    const localProvider = vi.fn();
    await expect(resolveComponentEntry(inline, undefined, localProvider)).resolves.toBe(inline);
    expect(localProvider).not.toHaveBeenCalled();
  });

  it('resolveComponentStories follows only the stories ref', async () => {
    const resolved = await resolveComponentStories(indexEntry, undefined, provider);
    expect(resolved.stories).toEqual([
      { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
    ]);
    // Only the story-docs file is fetched (not docgen/mdx).
    expect(provider).toHaveBeenCalledTimes(1);
    expect(provider).toHaveBeenCalledWith(
      undefined,
      './services/core/story-docs/button.json',
      undefined
    );
  });

  it('resolveDoc follows a standalone doc mdx ref', async () => {
    const docRow: DocV1 = {
      id: 'button--docs',
      name: 'Docs',
      mdx: { $ref: '../services/addon-docs/mdx/button.json#/components/button/docs/button--docs' },
    };
    const resolved = await resolveDoc(docRow, undefined, provider);
    expect(resolved).toEqual({
      id: 'button--docs',
      name: 'Docs',
      title: 'Button',
      content: '# Button',
    });
  });

  it('resolveDoc returns inline docs unchanged', async () => {
    const inlineDoc: Doc = { id: 'intro', name: 'Intro', title: 'Intro', content: '# Hi' };
    const localProvider = vi.fn();
    await expect(resolveDoc(inlineDoc, undefined, localProvider)).resolves.toBe(inlineDoc);
    expect(localProvider).not.toHaveBeenCalled();
  });
});

describe('validating referenced payloads', () => {
  /** Serves an index whose refs are honoured, and one ref target of the caller's choosing. */
  const providerServing = (refBody: unknown) => async (_request: unknown, path: string) =>
    path.includes('services') ? JSON.stringify(refBody) : '{}';

  it('rejects a docgen payload that is not a record', async () => {
    const component: ComponentManifestV1 = {
      id: 'button',
      name: 'Button',
      docgen: { $ref: '../services/core/docgen/button.json#/components/button' },
    };

    await expect(
      resolveComponentEntry(component, undefined, providerServing({ components: { button: [] } }))
    ).rejects.toThrow(ManifestGetError);
  });

  it('rejects a story-docs payload whose stories are a string', async () => {
    const component: ComponentManifestV1 = {
      id: 'button',
      name: 'Button',
      stories: { $ref: '../services/core/story-docs/button.json#/components/button' },
    };

    await expect(
      resolveComponentStories(
        component,
        undefined,
        providerServing({ components: { button: { stories: 'Primary' } } })
      )
    ).rejects.toThrow(ManifestGetError);
  });

  it('accepts story-docs whose stories are a record, which is what core emits', async () => {
    const component: ComponentManifestV1 = {
      id: 'button',
      name: 'Button',
      stories: { $ref: '../services/core/story-docs/button.json#/components/button' },
    };

    const resolved = await resolveComponentStories(
      component,
      undefined,
      providerServing({
        components: { button: { stories: { 'button--primary': { name: 'Primary' } } } },
      })
    );

    expect(resolved.stories).toEqual([{ name: 'Primary' }]);
  });
});
