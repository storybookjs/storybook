import { describe, it, expect, vi, afterEach } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createStorybookMcpHandler } from './index.ts';
import { createDocsToolset } from './tools.ts';
import type { StorybookContext } from './types.ts';
import smallManifestFixture from '../fixtures/small-manifest.fixture.json' with { type: 'json' };
import smallDocsManifestFixture from '../fixtures/small-docs-manifest.fixture.json' with { type: 'json' };

/**
 * Creates a manifestProvider mock that returns component manifest for components.json
 * and throws an error for docs.json (simulating no docs manifest available)
 */
function createManifestProviderMock() {
  return vi.fn().mockImplementation((_request: Request, path: string) => {
    if (path.includes('components.json')) {
      return Promise.resolve(JSON.stringify(smallManifestFixture));
    }
    // Simulate docs.json not found
    return Promise.reject(new Error('Not found'));
  });
}

/**
 * Creates a manifestProvider mock that returns both component and docs manifests
 */
function createManifestProviderMockWithDocs() {
  return vi.fn().mockImplementation((_request: Request, path: string) => {
    if (path.includes('components.json')) {
      return Promise.resolve(JSON.stringify(smallManifestFixture));
    }
    if (path.includes('docs.json')) {
      return Promise.resolve(JSON.stringify(smallDocsManifestFixture));
    }
    return Promise.reject(new Error('Not found'));
  });
}

describe('createStorybookMcpHandler', () => {
  let client: Client;
  let transport: StreamableHTTPClientTransport;
  let fetchMock: ReturnType<typeof vi.fn>;

  /**
   * Helper to setup client with a mock fetch that routes to our handler
   */
  async function setupClient(
    handler: Awaited<ReturnType<typeof createStorybookMcpHandler>>,
    context?: StorybookContext
  ) {
    // Mock global fetch to route to our handler
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const request = new Request(url, init);
      return await handler(request, context);
    });
    (global as any).fetch = fetchMock;

    // Create client and transport
    transport = new StreamableHTTPClientTransport(new URL('http://localhost:3000/mcp'));
    client = new Client({
      name: 'test-client',
      version: '1.0.0',
    });

    await client.connect(transport);
  }

  afterEach(async () => {
    if (client) {
      await client.close();
    }
    if (transport) {
      await transport.close();
    }
  });

  it.each([
    ['a null body', 'null', -32600],
    ['a message without jsonrpc', JSON.stringify({ id: 1, method: 'tools/list' }), -32600],
    ['a batch', JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'tools/list' }]), -32600],
    ['an unparseable body', '{bad', -32700],
  ])('should answer %s with a 400 JSON-RPC error', async (_, body, code) => {
    const handler = await createStorybookMcpHandler();

    const response = await handler(
      new Request('http://localhost/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body,
      })
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ jsonrpc: '2.0', error: { code } });
  });

  it('should handle initialize and list tools', async () => {
    const handler = await createStorybookMcpHandler();
    await setupClient(handler);

    const tools = await client.listTools();

    expect(tools.tools).toHaveLength(3);
    expect(tools.tools).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'docs-list',
          title: 'List All Documentation',
        }),
        expect.objectContaining({
          name: 'docs-show',
          title: 'Get Documentation',
        }),
        expect.objectContaining({
          name: 'docs-show-story',
          title: 'Get Documentation for Story',
        }),
      ])
    );
  });

  it('publishes equivalent documentation metadata and results over HTTP', async () => {
    const context = { manifestProvider: createManifestProviderMockWithDocs() };
    const { tools } = await createDocsToolset();
    await setupClient(await createStorybookMcpHandler(context));
    const registered = (await client.listTools()).tools;
    const args: Record<string, Record<string, unknown>> = {
      'docs-list': { withStoryIds: true },
      'docs-show': { id: 'getting-started' },
      'docs-show-story': { storyId: 'button--primary' },
    };

    for (const { handler, ...metadata } of tools) {
      expect(registered.find(({ name }) => name === metadata.name)).toMatchObject(metadata);
      const result = await client.callTool({ name: metadata.name, arguments: args[metadata.name] });
      expect(result).toEqual(await handler(args[metadata.name], context));
    }

    const show = tools.find(({ name }) => name === 'docs-show')!;
    const missing = { id: 'missing' };
    expect(await client.callTool({ name: show.name, arguments: missing })).toEqual(
      await show.handler(missing, context)
    );

    const invalidArgs = { id: 123 };
    const invalid = await client.callTool({ name: show.name, arguments: invalidArgs });
    const portableInvalid = await show.handler(invalidArgs, context);
    for (const result of [invalid, portableInvalid]) {
      expect(result.isError).toBe(true);
      expect(result.content).toEqual([
        { type: 'text', text: expect.stringContaining('Invalid arguments for tool docs-show') },
      ]);
    }
    expect(invalid.content).not.toEqual(portableInvalid.content);

    const list = tools.find(({ name }) => name === 'docs-list')!;
    expect(await client.callTool({ name: list.name })).toMatchObject({ isError: true });
    expect((await list.handler(undefined, context)).isError).toBeUndefined();
  });

  it('should include server instructions in initialize response', async () => {
    const handler = await createStorybookMcpHandler();
    await setupClient(handler);

    const instructions = client.getInstructions();
    expect(instructions).toBeDefined();
    expect(instructions).toMatchInlineSnapshot(`
      "## Documentation Workflow

      **CRITICAL: Never hallucinate component properties!** Before using ANY property on a component (even common-sounding ones like \`shadow\`), you MUST verify it is documented via these tools. If it is not documented, it does not exist — never assume props from naming conventions or other libraries; report it to the user instead.

      1. Call **docs-list** once at the start of the task to discover available component and docs IDs.
      2. Call **docs-show** with an \`id\` from that list to retrieve full component docs, props, usage examples, and stories.
      3. Call **docs-show-story** for extra docs on a story variant not covered by the component docs.

      Only use properties explicitly documented or shown in example stories. Only reference IDs returned by these tools; never guess IDs.

      ## Multi-Source Requests

      - With multiple sources configured, **docs-list** returns entries from every source; pass \`storybookId\` to **docs-show** to scope one.
      "
    `);
  });

  it('should call onSessionInitialize handler when provided', async () => {
    const onSessionInitialize = vi.fn();
    const handler = await createStorybookMcpHandler({ onSessionInitialize });
    await setupClient(handler);

    // The handler should be called during connect
    expect(onSessionInitialize).toHaveBeenCalledTimes(1);
    expect(onSessionInitialize).toHaveBeenCalledWith(
      expect.objectContaining({
        protocolVersion: expect.any(String),
        capabilities: expect.any(Object),
        clientInfo: expect.objectContaining({
          name: 'test-client',
          version: '1.0.0',
        }),
      })
    );
  });

  it('should use manifestProvider when calling docs-list', async () => {
    const manifestProvider = createManifestProviderMock();

    const handler = await createStorybookMcpHandler({
      manifestProvider,
    });
    await setupClient(handler);

    const result = await client.callTool({
      name: 'docs-list',
      arguments: {},
    });

    expect(manifestProvider).toHaveBeenCalledWith(
      expect.any(Request),
      './manifests/components.json',
      undefined
    );
    expect(result.content).toHaveLength(1);
    expect((result.content as any)[0]).toMatchObject({
      type: 'text',
      text: expect.stringContaining('# Components'),
    });
  });

  it('should forward handler-level sources into the transport context', async () => {
    const manifestProvider = createManifestProviderMockWithDocs();
    const sources = [
      { id: 'local', title: 'Local' },
      { id: 'remote', title: 'Remote', url: 'https://example.com/storybook' },
    ];

    const handler = await createStorybookMcpHandler({
      manifestProvider,
      sources,
    });
    await setupClient(handler);

    await client.callTool({
      name: 'docs-list',
      arguments: {},
    });

    expect(manifestProvider).toHaveBeenCalledWith(
      expect.any(Request),
      './manifests/components.json',
      sources[0]
    );
    expect(manifestProvider).toHaveBeenCalledWith(
      expect.any(Request),
      './manifests/docs.json',
      sources[0]
    );
    expect(manifestProvider).toHaveBeenCalledWith(
      expect.any(Request),
      './manifests/components.json',
      sources[1]
    );
    expect(manifestProvider).toHaveBeenCalledWith(
      expect.any(Request),
      './manifests/docs.json',
      sources[1]
    );
  });

  it('should allow per-request sources to override handler-level sources', async () => {
    const manifestProvider = createManifestProviderMockWithDocs();
    const handlerSources = [
      { id: 'handler', title: 'Handler', url: 'https://handler.example.com' },
    ];
    const requestSources = [
      { id: 'request', title: 'Request', url: 'https://request.example.com' },
    ];

    const handler = await createStorybookMcpHandler({
      manifestProvider,
      sources: handlerSources,
    });
    await setupClient(handler, {
      sources: requestSources,
    });

    await client.callTool({
      name: 'docs-list',
      arguments: {},
    });

    expect(manifestProvider).toHaveBeenCalledWith(
      expect.any(Request),
      './manifests/components.json',
      requestSources[0]
    );
    expect(manifestProvider).toHaveBeenCalledWith(
      expect.any(Request),
      './manifests/docs.json',
      requestSources[0]
    );
    expect(manifestProvider).not.toHaveBeenCalledWith(
      expect.any(Request),
      expect.any(String),
      handlerSources[0]
    );
  });

  describe('composition schema', () => {
    const sources = [
      { id: 'local', title: 'Local' },
      { id: 'remote', title: 'Remote', url: 'https://example.com/storybook' },
    ];

    async function listedStorybookIdInputs() {
      const { tools } = await client.listTools();
      return Object.fromEntries(
        tools.map((tool) => [
          tool.name,
          (tool.inputSchema.properties as Record<string, unknown> | undefined)?.storybookId,
        ])
      );
    }

    it('should advertise storybookId on the lookup tools when handler-level sources compose', async () => {
      const handler = await createStorybookMcpHandler({
        manifestProvider: createManifestProviderMockWithDocs(),
        sources,
      });
      await setupClient(handler);

      const inputs = await listedStorybookIdInputs();
      expect(inputs['docs-show']).toMatchObject({ type: 'string' });
      expect(inputs['docs-show-story']).toMatchObject({ type: 'string' });
      expect(inputs['docs-list']).toBeUndefined();
    });

    it('should not advertise storybookId for a single Storybook', async () => {
      const handler = await createStorybookMcpHandler({
        manifestProvider: createManifestProviderMockWithDocs(),
      });
      await setupClient(handler);

      const inputs = await listedStorybookIdInputs();
      expect(inputs['docs-show']).toBeUndefined();
      expect(inputs['docs-show-story']).toBeUndefined();
    });

    it('should advertise storybookId when only the per-request sources compose', async () => {
      const handler = await createStorybookMcpHandler({
        manifestProvider: createManifestProviderMockWithDocs(),
      });
      await setupClient(handler, { sources });

      const inputs = await listedStorybookIdInputs();
      expect(inputs['docs-show']).toMatchObject({ type: 'string' });
      expect(inputs['docs-show-story']).toMatchObject({ type: 'string' });
    });

    it('should route docs-show to the source named by storybookId', async () => {
      const manifestProvider = createManifestProviderMockWithDocs();
      const handler = await createStorybookMcpHandler({ manifestProvider, sources });
      await setupClient(handler);

      const result = await client.callTool({
        name: 'docs-show',
        arguments: { id: 'button', storybookId: 'remote' },
      });

      expect(result.isError).toBeFalsy();
      expect(manifestProvider).toHaveBeenCalledWith(
        expect.any(Request),
        './manifests/components.json',
        sources[1]
      );
      expect(manifestProvider).not.toHaveBeenCalledWith(
        expect.any(Request),
        expect.any(String),
        sources[0]
      );
    });

    it('should route docs-show-story to the source named by storybookId', async () => {
      const manifestProvider = createManifestProviderMockWithDocs();
      const handler = await createStorybookMcpHandler({ manifestProvider, sources });
      await setupClient(handler);

      const result = await client.callTool({
        name: 'docs-show-story',
        arguments: { storyId: 'button--primary', storybookId: 'remote' },
      });

      expect(result.isError).toBeFalsy();
      expect(manifestProvider).toHaveBeenCalledWith(
        expect.any(Request),
        './manifests/components.json',
        sources[1]
      );
    });

    it('should follow the sources of each request on one handler', async () => {
      const context: StorybookContext = {};
      const manifestProvider = createManifestProviderMockWithDocs();
      const handler = await createStorybookMcpHandler({ manifestProvider });
      await setupClient(handler, context);
      const showFromRemote = () =>
        client.callTool({ name: 'docs-show', arguments: { id: 'button', storybookId: 'remote' } });
      const remoteRead = [expect.any(Request), expect.any(String), sources[1]];

      expect((await listedStorybookIdInputs())['docs-show']).toBeUndefined();
      await showFromRemote();
      expect(manifestProvider).not.toHaveBeenCalledWith(...remoteRead);

      context.sources = sources;
      expect((await listedStorybookIdInputs())['docs-show']).toMatchObject({ type: 'string' });
      await showFromRemote();
      expect(manifestProvider).toHaveBeenCalledWith(...remoteRead);

      manifestProvider.mockClear();
      context.sources = undefined;
      expect((await listedStorybookIdInputs())['docs-show']).toBeUndefined();
      await showFromRemote();
      expect(manifestProvider).not.toHaveBeenCalledWith(...remoteRead);
    });
  });

  it('should call onListAllDocumentation handler when tool is invoked', async () => {
    const onListAllDocumentation = vi.fn();
    const manifestProvider = createManifestProviderMock();

    const handler = await createStorybookMcpHandler({
      manifestProvider,
      onListAllDocumentation,
    });
    await setupClient(handler);

    await client.callTool({
      name: 'docs-list',
      arguments: {},
    });

    expect(onListAllDocumentation).toHaveBeenCalledTimes(1);
    expect(onListAllDocumentation).toHaveBeenCalledWith({
      context: expect.objectContaining({
        request: expect.any(Request),
      }),
      manifests: { componentManifest: smallManifestFixture },
      resultText: expect.any(String),
    });
  });

  it('should call onGetDocumentation handler when tool is invoked', async () => {
    const onGetDocumentation = vi.fn();
    const manifestProvider = createManifestProviderMock();

    const handler = await createStorybookMcpHandler({
      manifestProvider,
      onGetDocumentation,
    });
    await setupClient(handler);

    const result = await client.callTool({
      name: 'docs-show',
      arguments: {
        id: 'button',
      },
    });

    expect(onGetDocumentation).toHaveBeenCalledTimes(1);
    expect(onGetDocumentation).toHaveBeenCalledWith({
      context: expect.objectContaining({
        request: expect.any(Request),
      }),
      input: { id: 'button' },
      foundDocumentation: expect.objectContaining({
        id: 'button',
        name: 'Button',
      }),
      resultText: expect.any(String),
    });

    expect(result.content).toHaveLength(1);
    expect((result.content as any)[0]).toMatchObject({
      type: 'text',
      text: expect.stringContaining('Button'),
    });
  });

  it('should handle errors gracefully when manifest is not available', async () => {
    const handler = await createStorybookMcpHandler();
    await setupClient(handler);

    const result = await client.callTool({
      name: 'docs-list',
      arguments: {},
    });

    expect(result.isError).toBe(true);
    expect((result.content as any)[0]).toMatchObject({
      type: 'text',
      text: expect.stringContaining('Error'),
    });
  });

  it('should handle a non-existent component ID in docs-show', async () => {
    const onGetDocumentation = vi.fn();
    const manifestProvider = createManifestProviderMock();

    const handler = await createStorybookMcpHandler({
      manifestProvider,
      onGetDocumentation,
    });
    await setupClient(handler);

    const result = await client.callTool({
      name: 'docs-show',
      arguments: {
        id: 'non-existent',
      },
    });

    // Should still call the handler
    expect(onGetDocumentation).toHaveBeenCalledTimes(1);
    expect(onGetDocumentation).toHaveBeenCalledWith({
      context: expect.objectContaining({
        request: expect.any(Request),
      }),
      input: { id: 'non-existent' },
    });

    expect(result.content).toHaveLength(1);
    expect((result.content as any)[0]).toMatchObject({
      type: 'text',
      text: expect.stringContaining('not found'),
    });
  });

  describe('with docs manifest', () => {
    it('should return docs entries in docs-list when docs manifest is available', async () => {
      const manifestProvider = createManifestProviderMockWithDocs();

      const handler = await createStorybookMcpHandler({
        manifestProvider,
      });
      await setupClient(handler);

      const result = await client.callTool({
        name: 'docs-list',
        arguments: {},
      });

      expect(manifestProvider).toHaveBeenCalledWith(
        expect.any(Request),
        './manifests/components.json',
        undefined
      );
      expect(manifestProvider).toHaveBeenCalledWith(
        expect.any(Request),
        './manifests/docs.json',
        undefined
      );

      expect(result.content).toHaveLength(1);
      const text = (result.content as any)[0].text;
      expect(text).toContain('# Components');
      expect(text).toContain('# Docs');
      expect(text).toContain('Getting Started');
    });

    it('should include docs manifest in onListAllDocumentation handler', async () => {
      const onListAllDocumentation = vi.fn();
      const manifestProvider = createManifestProviderMockWithDocs();

      const handler = await createStorybookMcpHandler({
        manifestProvider,
        onListAllDocumentation,
      });
      await setupClient(handler);

      await client.callTool({
        name: 'docs-list',
        arguments: {},
      });

      expect(onListAllDocumentation).toHaveBeenCalledTimes(1);
      expect(onListAllDocumentation).toHaveBeenCalledWith({
        context: expect.objectContaining({
          request: expect.any(Request),
        }),
        manifests: {
          componentManifest: smallManifestFixture,
          docsManifest: smallDocsManifestFixture,
        },
        resultText: expect.any(String),
      });
    });

    it('should return documentation for a docs entry', async () => {
      const onGetDocumentation = vi.fn();
      const manifestProvider = createManifestProviderMockWithDocs();

      const handler = await createStorybookMcpHandler({
        manifestProvider,
        onGetDocumentation,
      });
      await setupClient(handler);

      const result = await client.callTool({
        name: 'docs-show',
        arguments: {
          id: 'getting-started',
        },
      });

      expect(onGetDocumentation).toHaveBeenCalledTimes(1);
      expect(onGetDocumentation).toHaveBeenCalledWith({
        context: expect.objectContaining({
          request: expect.any(Request),
        }),
        input: { id: 'getting-started' },
        foundDocumentation: expect.objectContaining({
          id: 'getting-started',
          name: 'Getting Started',
        }),
        resultText: expect.any(String),
      });

      expect(result.content).toHaveLength(1);
      expect((result.content as any)[0]).toMatchObject({
        type: 'text',
        text: expect.stringContaining('Getting Started'),
      });
    });
  });
});
