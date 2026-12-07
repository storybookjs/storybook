import { createDocsToolset, type DocsTool, type StorybookContext } from '@storybook/mcp';
import { describe, expect, it, vi } from 'vitest';

import components from '../../fixtures/small-manifest.fixture.json' with { type: 'json' };
import docs from '../../fixtures/small-docs-manifest.fixture.json' with { type: 'json' };

const manifestProvider: NonNullable<StorybookContext['manifestProvider']> = async (
  _request,
  path
) => JSON.stringify(path.endsWith('components.json') ? components : docs);

async function toolsByName(context: StorybookContext) {
  const { tools } = await createDocsToolset(context);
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

  it('lists docs and stories and renders both standalone and story documentation', async () => {
    const onListAllDocumentation = vi.fn();
    const onGetDocumentation = vi.fn();
    const context = { manifestProvider, onListAllDocumentation, onGetDocumentation };
    const tools = await toolsByName(context);

    const list = tools.get('docs-list')!;
    const defaultResult = await list.handler(undefined);
    expect(defaultResult.content[0].text).toContain('getting-started');
    expect(defaultResult.content[0].text).not.toContain('button--primary');
    const listing = await list.handler({ withStoryIds: true });
    expect(listing.content[0].text).toContain('button--primary');
    expect(onListAllDocumentation).toHaveBeenLastCalledWith(
      expect.objectContaining({ context, resultText: listing.content[0].text })
    );

    const show = await tools.get('docs-show')!.handler({ id: 'getting-started' });
    expect(show.content[0].text).toContain('Welcome to the component library');
    expect(onGetDocumentation).toHaveBeenCalledWith(
      expect.objectContaining({
        context,
        input: { id: 'getting-started' },
        foundDocumentation: expect.objectContaining({ id: 'getting-started' }),
      })
    );

    const story = await tools.get('docs-show-story')!.handler({ storyId: 'button--primary' });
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
    const tools = await toolsByName({ manifestProvider: provider });
    const result = await tools.get(name)!.handler(input);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(`Invalid arguments for tool ${name}`);
    expect(provider).not.toHaveBeenCalled();
  });

  it('reports missing entries and unreadable manifests as tool results', async () => {
    const tools = await toolsByName({ manifestProvider });
    const missing = await tools.get('docs-show')!.handler({ id: 'missing' });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain('not found');

    const failed = await toolsByName({
      manifestProvider: async () => {
        throw new Error('Manifest storage unavailable');
      },
    });
    const result = await failed.get('docs-list')!.handler({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Manifest storage unavailable');
  });

  it('keeps composition metadata and manifest contexts isolated during concurrent calls', async () => {
    const remote = { id: 'remote', title: 'Remote', url: 'https://remote.example.com' };
    const sources = [{ id: 'local', title: 'Local' }, remote];
    const composedRequest = new Request('https://composed.example.com/mcp');
    const singleRequest = new Request('https://single.example.com/mcp');
    const composedProvider = vi.fn(manifestProvider);
    const singleProvider = vi.fn(manifestProvider);

    const [composed, single] = await Promise.all([
      toolsByName({ sources, request: composedRequest, manifestProvider: composedProvider }),
      toolsByName({ request: singleRequest, manifestProvider: singleProvider }),
    ]);

    for (const name of ['docs-show', 'docs-show-story']) {
      expect(composed.get(name)!.inputSchema.properties).toHaveProperty(
        'storybookId',
        expect.objectContaining({ type: 'string' })
      );
      expect(composed.get(name)!.inputSchema.required ?? []).not.toContain('storybookId');
      expect(single.get(name)!.inputSchema.properties).not.toHaveProperty('storybookId');
    }

    const [composedResult, singleResult] = await Promise.all([
      composed.get('docs-show')!.handler({ id: 'button', storybookId: 'remote' }),
      single.get('docs-show')!.handler({ id: 'button' }),
    ]);
    expect(composedResult.isError).toBeUndefined();
    expect(singleResult.isError).toBeUndefined();
    expect(composedProvider).toHaveBeenCalledWith(
      composedRequest,
      './manifests/components.json',
      remote
    );
    for (const [request, , source] of composedProvider.mock.calls) {
      expect(request).toBe(composedRequest);
      expect(source).toBe(remote);
    }
    expect(singleProvider).toHaveBeenCalledWith(
      singleRequest,
      './manifests/components.json',
      undefined
    );
  });
});
