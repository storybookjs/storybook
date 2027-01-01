import { ValibotJsonSchemaAdapter } from '@tmcp/adapter-valibot';
import { describe, expect, it, vi } from 'vitest';

import { createDocsToolset, type DocsTool, type StorybookContext } from '../tools.ts';
import components from '../../fixtures/small-manifest.fixture.json' with { type: 'json' };
import docs from '../../fixtures/small-docs-manifest.fixture.json' with { type: 'json' };

const manifestProvider: NonNullable<StorybookContext['manifestProvider']> = async (
  _request,
  path
) => JSON.stringify(path.endsWith('components.json') ? components : docs);

async function toolsByName(multiSource = false) {
  const { tools } = await createDocsToolset({ multiSource });
  return new Map(tools.map((tool): [string, DocsTool] => [tool.name, tool]));
}

describe('createDocsToolset', () => {
  it('publishes serializable JSON Schema with the docs tools’ metadata and defaults', async () => {
    const { tools } = await createDocsToolset();
    expect(tools.map(({ name, title }) => [name, title])).toEqual([
      ['docs-list', 'List All Documentation'],
      ['docs-show-story', 'Get Documentation for Story'],
      ['docs-show', 'Get Documentation'],
    ]);

    for (const { description, inputSchema, outputSchema } of tools) {
      expect(description).toEqual(expect.any(String));
      expect(description.length).toBeGreaterThan(0);
      expect(JSON.parse(JSON.stringify(inputSchema))).toEqual(inputSchema);
      expect(inputSchema).toMatchObject({ type: 'object', additionalProperties: false });
      expect(outputSchema).toBeUndefined();
    }

    const [list, story, show] = tools;
    expect(list.inputSchema.properties).toEqual({
      withStoryIds: { type: 'boolean', default: false, description: expect.any(String) },
    });
    expect(list.inputSchema.required ?? []).toEqual([]);
    expect(story.inputSchema.properties).toEqual({
      storyId: { type: 'string', description: expect.any(String) },
      componentId: { type: 'string', description: expect.any(String) },
      storyName: { type: 'string', description: expect.any(String) },
    });
    expect(story.inputSchema.required ?? []).toEqual([]);
    expect(show.inputSchema).toMatchObject({
      properties: { id: { type: 'string', description: expect.any(String) } },
      required: ['id'],
    });
    expect(show.inputSchema.properties).not.toHaveProperty('storybookId');
  });

  it('converts schemas when creating the toolset and reuses them across calls', async () => {
    const convert = vi.spyOn(ValibotJsonSchemaAdapter.prototype, 'toJsonSchema');
    try {
      const [list] = (await createDocsToolset()).tools;
      expect(convert).toHaveBeenCalledTimes(3);

      await list.handler({}, { manifestProvider });
      await list.handler({ withStoryIds: true }, { manifestProvider });
      expect(convert).toHaveBeenCalledTimes(3);
    } finally {
      convert.mockRestore();
    }
  });

  it('lists docs and stories and renders both standalone and story documentation', async () => {
    const onListAllDocumentation = vi.fn();
    const onGetDocumentation = vi.fn();
    const context = { manifestProvider, onListAllDocumentation, onGetDocumentation };
    const tools = await toolsByName();

    const list = tools.get('docs-list')!;
    const defaultResult = await list.handler(undefined, context);
    expect(defaultResult.content[0].text).toContain('getting-started');
    expect(defaultResult.content[0].text).not.toContain('button--primary');
    const listing = await list.handler({ withStoryIds: true }, context);
    expect(listing.content[0].text).toContain('button--primary');
    expect(onListAllDocumentation).toHaveBeenLastCalledWith(
      expect.objectContaining({ context, resultText: listing.content[0].text })
    );

    const show = await tools.get('docs-show')!.handler({ id: 'getting-started' }, context);
    expect(show.content[0].text).toContain('Welcome to the component library');
    expect(onGetDocumentation).toHaveBeenCalledWith(
      expect.objectContaining({
        context,
        input: { id: 'getting-started' },
        foundDocumentation: expect.objectContaining({ id: 'getting-started' }),
      })
    );

    const story = await tools
      .get('docs-show-story')!
      .handler({ storyId: 'button--primary' }, context);
    expect(story.content[0].text).toContain('Click Me');
    expect(story.isError).toBeUndefined();
  });

  it.each([
    ['docs-show', {}],
    ['docs-show', { id: 123 }],
    ['docs-show', { id: 'button', storybookId: 'local' }],
    ['docs-list', { withStoryIds: 'true' }],
    ['docs-list', null],
    ['docs-show-story', { storyId: [] }],
  ])('rejects invalid arguments for %s before loading manifests', async (name, input) => {
    const provider = vi.fn(manifestProvider);
    const tools = await toolsByName();
    const result = await tools.get(name)!.handler(input, { manifestProvider: provider });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(`Invalid arguments for tool ${name}`);
    expect(provider).not.toHaveBeenCalled();
  });

  it('reports missing entries and unreadable manifests as tool results', async () => {
    const tools = await toolsByName();
    const missing = await tools.get('docs-show')!.handler({ id: 'missing' }, { manifestProvider });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain('not found');

    const result = await tools.get('docs-list')!.handler(
      {},
      {
        manifestProvider: async () => {
          throw new Error('Manifest storage unavailable');
        },
      }
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Manifest storage unavailable');
  });

  it('publishes a source selector only on composed lookups and validates it', async () => {
    const tools = await toolsByName(true);
    expect(tools.get('docs-list')!.inputSchema.properties).not.toHaveProperty('storybookId');

    for (const name of ['docs-show', 'docs-show-story']) {
      const { inputSchema } = tools.get(name)!;
      expect(inputSchema.type).toBe('object');
      expect(inputSchema.properties).toHaveProperty(
        'storybookId',
        expect.objectContaining({ type: 'string' })
      );
      expect(inputSchema.required ?? []).toEqual(name === 'docs-show' ? ['id'] : []);
    }

    const provider = vi.fn(manifestProvider);
    const context = {
      sources: [{ id: 'remote', title: 'Remote', url: 'https://remote.example.com' }],
      manifestProvider: provider,
    };
    const show = tools.get('docs-show')!;
    const invalid = await show.handler({ id: 'button', storybookId: 5 }, context);
    expect(invalid).toMatchObject({
      isError: true,
      content: [{ type: 'text', text: expect.stringContaining('Invalid arguments') }],
    });
    const unknown = await show.handler({ id: 'button', storybookId: 'unknown' }, context);
    expect(unknown).toMatchObject({
      isError: true,
      content: [{ type: 'text', text: expect.stringContaining('unknown') }],
    });
    expect(provider).not.toHaveBeenCalled();
  });

  it.each([false, true])('rejects a mismatched context (multiSource: %s)', async (multiSource) => {
    const [list] = (await createDocsToolset({ multiSource })).tools;
    const provider = vi.fn(manifestProvider);
    const sources = multiSource
      ? [{ id: 'local', title: 'Local' }]
      : [{ id: 'remote', title: 'Remote', url: 'https://remote.example.com' }];

    await expect(list.handler({}, { sources, manifestProvider: provider })).resolves.toMatchObject({
      isError: true,
      content: [
        {
          type: 'text',
          text: expect.stringContaining(multiSource ? 'composed' : 'standalone'),
        },
      ],
    });
    expect(provider).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'isolates overlapping calls through the same tools (multiSource: %s)',
    async (multiSource) => {
      const { tools } = await createDocsToolset({ multiSource });
      const [, story, show] = tools;
      const metadata = JSON.stringify(tools);

      function requestFixture(label: string) {
        const source = { id: 'remote', title: label, url: `https://${label}.example.com` };
        const request = new Request(`https://${label}.example.com/mcp`);
        const started = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const provider = vi.fn<NonNullable<StorybookContext['manifestProvider']>>(
          async (...args) => {
            started.resolve();
            await release.promise;
            return (await manifestProvider(...args)).replace('Click Me', label);
          }
        );
        const context = {
          sources: multiSource ? [source] : undefined,
          request,
          manifestProvider: provider,
          onGetDocumentation: vi.fn(),
        };
        return { source, context, started, release };
      }

      const first = requestFixture('first-snippet');
      const second = requestFixture('second-snippet');
      const selector = multiSource ? { storybookId: 'remote' } : {};
      const args = { storyId: 'button--primary', ...selector };
      const firstPending = story.handler(args, first.context);
      const secondPending = story.handler(args, second.context);

      const prematureCompletion = (pending: Promise<unknown>) =>
        pending.then(() => {
          throw new Error('Tool completed before entering both manifest providers');
        });

      let secondResult: Awaited<typeof secondPending>;
      try {
        await Promise.race([
          Promise.all([first.started.promise, second.started.promise]),
          prematureCompletion(firstPending),
          prematureCompletion(secondPending),
        ]);
        second.release.resolve();
        secondResult = await secondPending;
      } finally {
        first.release.resolve();
        second.release.resolve();
        await Promise.allSettled([firstPending, secondPending]);
      }
      const firstResult = await firstPending;

      expect(firstResult.isError).toBeUndefined();
      expect(firstResult.content[0].text).toContain('first-snippet');
      expect(firstResult.content[0].text).not.toContain('second-snippet');
      expect(secondResult.isError).toBeUndefined();
      expect(secondResult.content[0].text).toContain('second-snippet');
      expect(secondResult.content[0].text).not.toContain('first-snippet');

      const input = { id: 'button', ...selector };
      await Promise.all([show.handler(input, first.context), show.handler(input, second.context)]);
      for (const { context, source } of [first, second]) {
        expect(context.manifestProvider).toHaveBeenCalled();
        for (const [request, , receivedSource] of context.manifestProvider.mock.calls) {
          expect(request).toBe(context.request);
          expect(receivedSource).toBe(multiSource ? source : undefined);
        }
        expect(context.onGetDocumentation).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            context,
            input,
            resultText: expect.stringContaining(source.title),
          })
        );
      }

      await expect(
        story.handler({ storyId: 'missing', ...selector }, first.context)
      ).resolves.toMatchObject({
        isError: true,
        content: [{ type: 'text', text: expect.stringContaining('missing') }],
      });
      expect(JSON.stringify(tools)).toBe(metadata);
    }
  );

  it('propagates a rejected embedder hook', async () => {
    const [list] = (await createDocsToolset()).tools;
    const error = new Error('Usage hook failed');
    const context = {
      manifestProvider,
      onListAllDocumentation: vi.fn().mockRejectedValue(error),
    };

    await expect(list.handler({}, context)).rejects.toBe(error);
  });
});
