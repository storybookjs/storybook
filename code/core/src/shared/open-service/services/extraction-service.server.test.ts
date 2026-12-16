import { afterEach, describe, expect, it, vi } from 'vitest';

import { forEachInput } from '../../../common/utils/provider-list.ts';
import type { IndexEntry } from '../../../types/modules/indexer.ts';
import { buildStaticFiles, clearRegistry } from '../server.ts';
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
    extractSomeCommand: 'extractSomeStoryDocs',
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

  it('are the ones the extract-some command is given, in one call of the provider, each as the extract command extracts it', async () => {
    const provider = vi.fn(forEachInput(async (input: ExtractionInput) => payloadOf(input)));
    const service = registerWith(provider);

    const payloads = await service.commands.extractSomeStoryDocs({
      ids: ['card', 'not-in-the-index', 'button'],
    });

    expect(titlesOf(provider)).toEqual([['Card', 'Button']]);
    expect(payloads.map(({ id }) => id)).toEqual(['card', 'button']);
    expect(service.queries.storyDocs.get({ id: 'card', scope: 'all' })).toMatchObject({
      name: 'Card',
    });
  });

  it('fail the static build when one of them fails', async () => {
    registerWith(
      forEachInput(async (input: ExtractionInput) => {
        if (input.entry.title === 'Card') {
          throw new Error('Card cannot be extracted');
        }
        return payloadOf(input);
      })
    );

    await expect(buildStaticFiles()).rejects.toThrow('Card cannot be extracted');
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
