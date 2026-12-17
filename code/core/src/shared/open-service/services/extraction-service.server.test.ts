import { afterEach, describe, expect, it, vi } from 'vitest';

import { forEachInput } from '../../../common/utils/provider-list.ts';
import type { IndexEntry } from '../../../types/modules/indexer.ts';
import { buildStaticFiles, clearRegistry, getRegisteredServices } from '../server.ts';
import { serviceRegistryApi } from '../service-registry.ts';
import { createServiceRuntime } from '../service-runtime.ts';
import { type ExtractionInput, registerExtractionService } from './extraction-service.server.ts';
import { storyDocsServiceDef } from './story-docs/definition.ts';
import {
  makeGetIndex,
  makeStoryDocsPayload,
  makeStoryEntry,
} from './story-docs/story-docs.test-helpers.ts';

afterEach(() => {
  clearRegistry();
});

type Result = PromiseSettledResult<ReturnType<typeof makeStoryDocsPayload> | undefined>;

const registerWith = (
  provider: (inputs: readonly ExtractionInput[]) => Promise<Result[]>,
  options: { reuseStored?: () => boolean } = {}
) =>
  registerExtractionService(storyDocsServiceDef, {
    getIndex: makeGetIndex([
      makeStoryEntry('button--primary', 'Button'),
      makeStoryEntry('button--secondary', 'Button'),
      makeStoryEntry('card--primary', 'Card'),
    ]),
    provider,
    buildErrorPayload: ({ id, entry, error }) => ({
      id,
      name: entry.title,
      path: entry.importPath,
      stories: {},
      error,
    }),
    queryName: 'storyDocs',
    extractCommand: 'extractStoryDocs',
    extractManyCommand: 'extractManyStoryDocs',
    extractAllCommand: 'extractAllStoryDocs',
    toQueryInput: (id) => ({ id, scope: 'all' as const }),
    ...options,
  });

// For a provider that extracts one component per call.
const register = (
  provider: (input: ExtractionInput) => Promise<ReturnType<typeof makeStoryDocsPayload>>,
  options: { reuseStored?: () => boolean } = {}
) => registerWith(forEachInput(provider), options);

describe('the components that are asked for together', () => {
  const payloadOf = ({ entry }: ExtractionInput) =>
    makeStoryDocsPayload({ id: entry.title.toLowerCase(), name: entry.title });
  const titlesOf = (provider: { mock: { calls: [readonly ExtractionInput[]][] } }) =>
    provider.mock.calls.map(([inputs]) => inputs.map(({ entry }) => entry.title));

  it('are every component of the index for the extract-all command, in one call of the provider', async () => {
    const provider = vi.fn(forEachInput(async (input: ExtractionInput) => payloadOf(input)));
    const service = registerWith(provider);

    await service.commands.extractAllStoryDocs(undefined);

    expect(titlesOf(provider)).toEqual([['Button', 'Card']]);
    expect(Object.keys(service.queries.storyDocsForAllComponents.get(undefined))).toEqual([
      'button',
      'card',
    ]);
  });

  it('are every component of the index for the static build, in one call of the provider', async () => {
    const provider = vi.fn(forEachInput(async (input: ExtractionInput) => payloadOf(input)));
    registerWith(provider);

    const store = await buildStaticFiles();

    expect(titlesOf(provider)).toEqual([['Button', 'Card']]);
    // Each file holds the state that extracting its component alone leaves.
    expect(store).toEqual({
      'core/story-docs/button.json': {
        components: { button: makeStoryDocsPayload({ id: 'button', name: 'Button' }) },
        nonManifestStories: {},
      },
      'core/story-docs/card.json': {
        components: { card: makeStoryDocsPayload({ id: 'card', name: 'Card' }) },
        nonManifestStories: {},
      },
    });
  });

  it('are the ones the extract-many command is given, in one call of the provider, each as the extract command extracts it', async () => {
    const provider = vi.fn(forEachInput(async (input: ExtractionInput) => payloadOf(input)));
    const service = registerWith(provider);

    const payloads = await service.commands.extractManyStoryDocs({
      ids: ['card', 'not-in-the-index', 'button'],
    });

    expect(titlesOf(provider)).toEqual([['Card', 'Button']]);
    expect(payloads.map(({ id }) => id)).toEqual(['card', 'button']);
    expect(service.queries.storyDocs.get({ id: 'card', scope: 'all' })).toMatchObject({
      name: 'Card',
    });
  });

  it('do not include a component whose extraction is running, or one that is asked for twice', async () => {
    const button = Promise.withResolvers<ReturnType<typeof makeStoryDocsPayload>>();
    const provider = vi.fn(
      forEachInput(async (input: ExtractionInput) =>
        input.entry.title === 'Button' ? button.promise : payloadOf(input)
      )
    );
    const service = registerWith(provider);
    const running = service.commands.extractStoryDocs({ id: 'button' });

    const many = service.commands.extractManyStoryDocs({ ids: ['button', 'card', 'card'] });
    button.resolve(makeStoryDocsPayload({ id: 'button', name: 'Button' }));

    // The extraction that was running is joined, and its payload is returned with the others.
    expect((await many).map(({ id }) => id)).toEqual(['button', 'card']);
    await running;
    expect(titlesOf(provider)).toEqual([['Button'], ['Card']]);
  });

  it.each([
    [
      'fails',
      async (): Promise<never> => {
        throw new Error('Card cannot be extracted');
      },
      'Card cannot be extracted',
    ],
    // As the extract command validates what it returns.
    ['has a payload that the service refuses', async () => ({ id: 'card' }) as never, 'stories'],
  ])('fail the static build when one of them %s', async (_, extractCard, message) => {
    registerWith(
      forEachInput(async (input: ExtractionInput) =>
        input.entry.title === 'Card' ? extractCard() : payloadOf(input)
      )
    );

    await expect(buildStaticFiles()).rejects.toThrow(message);
  });

  it('does not treat a separate non-static runtime as a static build and runs fresh on subsequent static builds', async () => {
    const gate = Promise.withResolvers<void>();
    let call = 0;
    const provider = vi.fn(async (inputs: readonly ExtractionInput[]) => {
      const currentCall = ++call;
      if (currentCall === 1) {
        await gate.promise;
      }
      return inputs.map((input) => ({
        status: 'fulfilled' as const,
        value: makeStoryDocsPayload({
          id: input.entry.title.toLowerCase(),
          name: `${input.entry.title}#${currentCall}`,
        }),
      }));
    });
    registerWith(provider);

    // Start a static build; its batch pauses on `gate`.
    const firstBuild = buildStaticFiles();
    await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(1));

    // A separate runtime created without `isStaticBuild: true` runs its own extraction instead of
    // consuming the static build's batch.
    const registeredDef = getRegisteredServices().find((s) => s.id === storyDocsServiceDef.id)!;
    const otherRuntime = createServiceRuntime(registeredDef as typeof storyDocsServiceDef, {
      registryApi: serviceRegistryApi,
    });
    await expect(otherRuntime.commands.extractStoryDocs({ id: 'button' })).resolves.toMatchObject({
      name: 'Button#2',
    });

    gate.resolve();
    const firstStore = await firstBuild;
    expect(firstStore['core/story-docs/button.json']).toMatchObject({
      components: { button: { name: 'Button#1' } },
    });

    // A second static build starts a fresh provider batch instead of reusing the first one.
    const secondStore = await buildStaticFiles();
    expect(secondStore['core/story-docs/button.json']).toMatchObject({
      components: { button: { name: 'Button#3' } },
    });
    expect(titlesOf(provider)).toEqual([['Button', 'Card'], ['Button'], ['Button', 'Card']]);
  });
});

describe('the inputs every extraction of one story index shares', () => {
  it('cannot be changed by a provider', async () => {
    const seen: string[][] = [];
    const service = register(async ({ storyEntries }) => {
      seen.push(storyEntries.map(({ id }) => id));
      try {
        (storyEntries as IndexEntry[]).reverse();
      } catch {}
      return makeStoryDocsPayload();
    });

    await service.commands.extractStoryDocs({ id: 'button' });
    await service.commands.extractStoryDocs({ id: 'button' });

    expect(seen).toEqual([
      ['button--primary', 'button--secondary'],
      ['button--primary', 'button--secondary'],
    ]);
  });

  it('still hold a component that a bulk extraction reused', async () => {
    const provider = vi.fn(async () => makeStoryDocsPayload());
    const service = register(provider, { reuseStored: () => true });

    await service.commands.extractStoryDocs({ id: 'button' });
    await service.commands.extractAllStoryDocs(undefined);

    await expect(service.commands.extractStoryDocs({ id: 'button' })).resolves.toEqual(
      makeStoryDocsPayload()
    );
    expect(provider).toHaveBeenCalledTimes(3);
  });
});
